// Called only after application ownership / employer job ownership was established.
async function linkedResume(row, ownerOnly = true) {
  const response = await fetch(`${process.env.RESUME_SERVICE_URL || 'http://resume-service:3000'}/api/resumes/internal/${row.resume_id}/content`, {
    headers: { 'x-internal-service-token': process.env.INTERNAL_SERVICE_TOKEN },
  });
  if (!response.ok) return null;
  const data = (await response.json()).data;
  return !ownerOnly || data.userId === row.user_id ? data : null;
}
module.exports = { linkedResume };
