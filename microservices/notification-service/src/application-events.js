// Turns application events into notifications. Text is stored in English; the web app translates the titles it knows
// (src/utils/notification-text.js), so change both together.
const INSERT = "INSERT INTO notifications(user_id,title,message,type,link,metadata) VALUES($1,$2,$3,$4,$5,$6::jsonb)";

const add = (client, { userId, title, message, type, link, metadata }) =>
  client.query(INSERT, [userId, title, message, type, link, JSON.stringify(metadata)]);

const applicationEventHandlers = {
  "application.status_changed": (client, { payload }) =>
    add(client, {
      userId: payload.userId,
      title: "Application status updated",
      message: `Your application is now ${payload.status}.`,
      type: "application_status",
      link: "/dashboard",
      metadata: payload,
    }),

  "application.submitted": async (client, { payload }) => {
    const { employerId, applicantName, jobTitle, ...own } = payload;
    await add(client, {
      userId: payload.userId,
      title: "Application submitted",
      message: "Your application was submitted successfully.",
      type: "success",
      link: "/dashboard",
      metadata: own,
    });
    // Jobs imported without an owner, and events queued before these fields existed, have nobody to tell.
    if (!employerId) return;
    await add(client, {
      userId: employerId,
      title: "New application received",
      message: `${applicantName} applied for ${jobTitle}.`,
      type: "info", // the table only accepts the types listed in migrations/001_notifications.sql
      link: `/employer/jobs/${payload.jobId}/applicants`,
      metadata: { applicationId: payload.applicationId, jobId: payload.jobId, applicantName, jobTitle },
    });
  },
};

module.exports = { applicationEventHandlers };
