// The ONE event consumer of interview-service (consumer group interview-service.v1, shared by all replicas).
// A later phase adds its handler module to handlerModules(); it never creates a second consumer.
const kit = require("@jobportal/service-kit");
const { jobEventHandlers } = require("./cv-studio/job-events");
const { handoffEventHandlers } = require("./cv-studio/handoff-events");

const SERVICE = "interview-service";

const handlerModules = (deps = {}, logger) => [jobEventHandlers({ logger, ...deps.jobEvents }), handoffEventHandlers({ logger, ...deps.handoffEvents })];

function buildHandlers(modules) {
  const merged = {};
  for (const module of modules) {
    for (const [type, handler] of Object.entries(module)) {
      if (merged[type]) throw new Error(`duplicate event handler: ${type}`);
      merged[type] = handler;
    }
  }
  return merged;
}

function createInterviewConsumer({ pool, logger, createEventConsumer = kit.createEventConsumer, deps = {} }) {
  return createEventConsumer({ service: SERVICE, pool, logger, handlers: buildHandlers(handlerModules(deps, logger)) });
}

module.exports = { SERVICE, handlerModules, buildHandlers, createInterviewConsumer };
