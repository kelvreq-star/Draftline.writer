import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const rulesSource = fs.readFileSync('firestore.rules', 'utf8');

test('Dirty Dozen security invariants are enforced in firestore.rules', () => {
  // 1. Global deny-all safety net is first
  assert.match(rulesSource, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);

  // 2. Email verification required for writes
  assert.match(rulesSource, /request\.auth\.token\.email_verified == true/);

  // 3. Strict ID validation regex and length bounds
  assert.match(rulesSource, /function isValidId\(id\)/);
  assert.match(rulesSource, /id\.size\(\) <= 128/);

  // 4. All list queries enforce ownership or team membership
  assert.doesNotMatch(rulesSource, /allow list:\s*if\s*isSignedIn\(\)\s*;/);

  // 5. Teams & teamInvites cannot be listed arbitrarily
  assert.match(rulesSource, /match \/teamInvites\/\{inviteCode\}[\s\S]*allow list: if false;/);
  assert.match(rulesSource, /match \/teams\/\{teamId\}[\s\S]*allow list: if false;/);

  // 6. Team members prevent self-assigned owner escalation on invite join
  assert.match(rulesSource, /incoming\(\)\.role == get\(\/databases\/\$\(database\)\/documents\/teamInvites\/\$\(incoming\(\)\.inviteCode\)\)\.data\.defaultRole/);

  // 7. Team documents require editor or owner role to mutate (reviewers cannot write)
  assert.match(rulesSource, /match \/documents\/\{documentId\}[\s\S]*isTeamEditorOrOwner\(teamId\)/);

  // 8. Backups remain immutable and gated on parent document ownership
  assert.match(rulesSource, /match \/backups\/\{backupId\}[\s\S]*allow update: if false;/);

  // 9. Terminal state lock on completed projects
  assert.match(rulesSource, /existing\(\)\.status != 'completed'/);

  // 10. PII users collection forbids list and scopes get strictly to owner
  assert.match(rulesSource, /match \/users\/\{userId\}[\s\S]*allow list: if false;/);

  // 11. Ethnography studies require isValidEthnographyNote and strict ownerId scoping
  assert.match(rulesSource, /match \/ethnographies\/\{ethnographyId\}[\s\S]*isValidEthnographyNote\(incoming\(\)\)/);
  assert.match(rulesSource, /match \/ethnographies\/\{ethnographyId\}[\s\S]*allow list: if isSignedIn\(\) && existing\(\)\.ownerId == request\.auth\.uid;/);

  // 12. Document tabs enforce parent ownership and prevent self-parenting
  assert.match(rulesSource, /function isValidParentDocumentRef\(documentId, parentId\)/);
  assert.match(rulesSource, /parentId != documentId/);
});
