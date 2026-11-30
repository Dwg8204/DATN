import api from '../../../services/api';

// A Full Test links to the exact published version selected by its editor.
export async function loadTestPreview(testId, snapshotId, loadCurrent, signal) {
  if (!snapshotId) return loadCurrent(testId, signal);
  const { data } = await api.get(`/admin/tests/${testId}/snapshots/${snapshotId}/preview`, { signal });
  const parts = Object.fromEntries(
    Object.entries(data.parts).map(([number, part]) => ['part' + number, part]),
  );
  return { ...data, ...parts, id: testId, status: 'PUBLISHED' };
}
