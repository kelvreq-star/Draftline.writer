export interface GoogleDocSummary {
  id: string;
  name: string;
  modifiedTime: string;
  webViewLink: string;
  ownerName: string;
}

export interface ParsedGoogleDoc {
  documentId: string;
  title: string;
  content: string;
  wordCount: number;
  endIndex: number;
  webViewLink: string;
  revisionId?: string;
}

export class GoogleWorkspaceAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GoogleWorkspaceAuthError';
  }
}

interface DocsParagraphElement {
  textRun?: {
    content?: string;
  };
}

interface DocsStructuralElement {
  startIndex?: number;
  endIndex?: number;
  paragraph?: {
    bullet?: unknown;
    paragraphStyle?: {
      namedStyleType?: string;
    };
    elements?: DocsParagraphElement[];
  };
  table?: {
    tableRows?: Array<{
      tableCells?: Array<{
        content?: DocsStructuralElement[];
      }>;
    }>;
  };
}

interface DocsDocumentResponse {
  documentId: string;
  title?: string;
  revisionId?: string;
  body?: {
    content?: DocsStructuralElement[];
  };
}

interface DriveFileItem {
  id: string;
  name: string;
  modifiedTime?: string;
  webViewLink?: string;
  owners?: Array<{ displayName?: string }>;
}

function getDocEditUrl(documentId: string): string {
  return `https://docs.google.com/document/d/${encodeURIComponent(documentId)}/edit`;
}

async function parseApiError(res: Response, fallbackMessage: string): Promise<Error> {
  if (res.status === 401 || res.status === 403) {
    let detail = '';
    try {
      const json = (await res.json()) as { error?: { message?: string } };
      detail = json.error?.message || '';
    } catch {
      // ignore parse failure
    }
    if (res.status === 401 || /insufficient|scope|credentials|unauthenticated/i.test(detail)) {
      return new GoogleWorkspaceAuthError(
        detail || 'Google Workspace session expired. Please reconnect Google Docs.'
      );
    }
    return new Error(detail || fallbackMessage);
  }

  try {
    const json = (await res.json()) as { error?: { message?: string } };
    return new Error(json.error?.message || fallbackMessage);
  } catch {
    return new Error(fallbackMessage);
  }
}

function extractParagraphText(elements?: DocsParagraphElement[]): string {
  if (!elements) return '';
  return elements.map((el) => el.textRun?.content ?? '').join('');
}

function extractDocumentContent(structuralElements: DocsStructuralElement[] = []): {
  content: string;
  endIndex: number;
} {
  const blocks: string[] = [];
  let maxEndIndex = 1;

  for (const element of structuralElements) {
    if (typeof element.endIndex === 'number' && element.endIndex > maxEndIndex) {
      maxEndIndex = element.endIndex;
    }

    if (element.paragraph) {
      const rawText = extractParagraphText(element.paragraph.elements).replace(/\n$/, '');
      const styleType = element.paragraph.paragraphStyle?.namedStyleType || 'NORMAL_TEXT';
      const isBullet = Boolean(element.paragraph.bullet);

      if (!rawText.trim()) {
        blocks.push('');
        continue;
      }

      if (styleType === 'HEADING_1') {
        blocks.push(`# ${rawText.trim()}`);
      } else if (styleType === 'HEADING_2') {
        blocks.push(`## ${rawText.trim()}`);
      } else if (styleType === 'HEADING_3') {
        blocks.push(`### ${rawText.trim()}`);
      } else if (isBullet) {
        blocks.push(`- ${rawText.trim()}`);
      } else {
        blocks.push(rawText);
      }
    } else if (element.table?.tableRows) {
      for (const row of element.table.tableRows) {
        const cellTexts = (row.tableCells || [])
          .map((cell) => {
            const inner = extractDocumentContent(cell.content || []).content.trim();
            return inner.replace(/\s*\n+\s*/g, ' ');
          })
          .filter(Boolean);
        if (cellTexts.length > 0) {
          blocks.push(cellTexts.join(' | '));
        }
      }
    }
  }

  // Collapse excessive trailing newlines cleanly while preserving paragraph breaks
  const content = blocks.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return { content, endIndex: maxEndIndex };
}

function countPlainWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

export async function listGoogleDocs(
  accessToken: string,
  searchQuery = ''
): Promise<GoogleDocSummary[]> {
  const cleanSearch = searchQuery.trim().replace(/['\\]/g, '\\$&');
  const qParts = [
    "mimeType='application/vnd.google-apps.document'",
    'trashed=false',
  ];
  if (cleanSearch) {
    qParts.push(`name contains '${cleanSearch}'`);
  }

  const params = new URLSearchParams({
    q: qParts.join(' and '),
    fields: 'files(id,name,modifiedTime,webViewLink,owners(displayName))',
    orderBy: 'modifiedTime desc',
    pageSize: '25',
  });

  const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!res.ok) {
    throw await parseApiError(res, 'Unable to list Google Docs from Google Drive.');
  }

  const data = (await res.json()) as { files?: DriveFileItem[] };
  return (data.files || []).map((file) => ({
    id: file.id,
    name: file.name || 'Untitled Google Doc',
    modifiedTime: file.modifiedTime || '',
    webViewLink: file.webViewLink || getDocEditUrl(file.id),
    ownerName: file.owners?.[0]?.displayName || 'You',
  }));
}

export async function readGoogleDoc(
  accessToken: string,
  documentId: string
): Promise<ParsedGoogleDoc> {
  const res = await fetch(
    `https://docs.googleapis.com/v1/documents/${encodeURIComponent(documentId)}`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  if (!res.ok) {
    throw await parseApiError(res, 'Unable to read this Google Doc.');
  }

  const doc = (await res.json()) as DocsDocumentResponse;
  const { content, endIndex } = extractDocumentContent(doc.body?.content || []);
  return {
    documentId: doc.documentId,
    title: doc.title || 'Untitled Google Doc',
    content,
    wordCount: countPlainWords(content),
    endIndex,
    webViewLink: getDocEditUrl(doc.documentId),
    revisionId: doc.revisionId,
  };
}

export async function createGoogleDocFromDraft(
  accessToken: string,
  title: string,
  content: string
): Promise<{ documentId: string; title: string; webViewLink: string }> {
  const cleanTitle = title.trim() || 'Untitled Draft';
  const createRes = await fetch('https://docs.googleapis.com/v1/documents', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ title: cleanTitle }),
  });

  if (!createRes.ok) {
    throw await parseApiError(createRes, 'Unable to create Google Doc.');
  }

  const created = (await createRes.json()) as DocsDocumentResponse;
  const documentId = created.documentId;

  if (content.length > 0) {
    const updateRes = await fetch(
      `https://docs.googleapis.com/v1/documents/${encodeURIComponent(documentId)}:batchUpdate`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          requests: [
            {
              insertText: {
                location: { index: 1 },
                text: content,
              },
            },
          ],
        }),
      }
    );

    if (!updateRes.ok) {
      throw await parseApiError(
        updateRes,
        'Created Google Doc, but failed while writing draft content.'
      );
    }
  }

  return {
    documentId,
    title: created.title || cleanTitle,
    webViewLink: getDocEditUrl(documentId),
  };
}

export async function updateExistingGoogleDoc(
  accessToken: string,
  documentId: string,
  title: string,
  content: string
): Promise<{ documentId: string; title: string; webViewLink: string }> {
  const current = await readGoogleDoc(accessToken, documentId);
  const requests: Array<Record<string, unknown>> = [];

  if (current.endIndex > 2) {
    requests.push({
      deleteContentRange: {
        range: {
          startIndex: 1,
          endIndex: current.endIndex - 1,
        },
      },
    });
  }

  if (content.length > 0) {
    requests.push({
      insertText: {
        location: { index: 1 },
        text: content,
      },
    });
  }

  if (requests.length > 0) {
    const batchRes = await fetch(
      `https://docs.googleapis.com/v1/documents/${encodeURIComponent(documentId)}:batchUpdate`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ requests }),
      }
    );

    if (!batchRes.ok) {
      throw await parseApiError(batchRes, 'Unable to update Google Doc content.');
    }
  }

  const cleanTitle = title.trim() || 'Untitled Draft';
  if (cleanTitle !== current.title) {
    const renameRes = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(documentId)}`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ name: cleanTitle }),
      }
    );

    if (!renameRes.ok) {
      throw await parseApiError(renameRes, 'Updated content, but unable to rename Google Doc.');
    }
  }

  return {
    documentId,
    title: cleanTitle,
    webViewLink: getDocEditUrl(documentId),
  };
}

export async function trashGoogleDoc(accessToken: string, documentId: string): Promise<void> {
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(documentId)}`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ trashed: true }),
    }
  );

  if (!res.ok) {
    throw await parseApiError(res, 'Unable to move Google Doc to Trash.');
  }
}
