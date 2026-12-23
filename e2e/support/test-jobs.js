/**
 * Helpers to create / remove a job through the real employer API (no mocks). A job posted by an employer waits for an
 * admin's approval and is hidden until then, so createJob approves it: set E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD.
 *
 *   const employer = await registerUser(request, { role: "employer" });
 *   const job = await createJob(request, employer);       // approved, so visible publicly
 *   ...
 *   await deleteJob(request, employer, job.id);           // clean up the shared staging DB
 */
import { API_URL } from "./test-users.js";

const authHeaders = ({ token }) => ({ Authorization: `Bearer ${token}` });

let adminLogin; // one login per worker

/** Approves a posted job as the staging test admin. */
async function approveJob(request, id) {
  const { E2E_ADMIN_EMAIL: email, E2E_ADMIN_PASSWORD: password } = process.env;
  if (!email || !password) throw new Error("set E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD: a new job needs an admin's approval");
  adminLogin ??= request.post(`${API_URL}/api/auth/login`, { data: { email, password } }).then((r) => r.json());
  const { token } = (await adminLogin).data;
  const response = await request.patch(`${API_URL}/api/jobs/${id}/status`, {
    headers: authHeaders({ token }),
    data: { approvalStatus: "approved" },
  });
  if (!response.ok()) throw new Error(`approveJob failed ${response.status()}: ${await response.text()}`);
  return (await response.json()).data;
}

/** POST /api/jobs as an employer. Returns the created job (with its id). */
export async function createJob(request, employer, overrides = {}) {
  const stamp = Date.now();
  const response = await request.post(`${API_URL}/api/jobs`, {
    headers: authHeaders(employer),
    data: {
      title: `E2E Backend Engineer ${stamp}`,
      company: "E2E Test Company",
      location: "Ho Chi Minh City",
      type: "Full-time",
      experience: "Mid Level",
      salary: "$60k - $90k",
      skills: "Node.js, PostgreSQL, Docker",
      description: "Build and maintain REST APIs for the recruitment platform.",
      requirements: "3 years of Node.js experience\nSolid SQL knowledge",
      responsibilities: "Design APIs\nReview pull requests",
      benefits: "Flexible hours\n13th month salary",
      ...overrides,
    },
  });
  if (!response.ok()) {
    throw new Error(`createJob failed ${response.status()}: ${await response.text()}`);
  }
  return approveJob(request, (await response.json()).data.id);
}

/** DELETE /api/jobs/:id as the owning employer (best effort, never throws). */
export async function deleteJob(request, employer, id) {
  try {
    await request.delete(`${API_URL}/api/jobs/${id}`, { headers: authHeaders(employer) });
  } catch {
    // Cleanup must not fail the test run.
  }
}
