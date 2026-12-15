/*
 * Copyright Wazuh
 * SPDX-License-Identifier: Apache-2.0
 */

import { Lifecycle, Request, ResponseToolkit, Server } from '@hapi/hapi';
import { schema } from '@osd/config-schema';
import { Logger } from 'src/core/server';
import { TaskInfo } from '../../../common/healthcheck';
import { HealthCheck } from './health_check';

const getTaskList = (tasksAsString: string) => tasksAsString.split(',');

type ResponseType = (params: any) => Lifecycle.ReturnValue;

interface InjectedProps {
  healthcheck: HealthCheck;
  logger: Logger;
  // The not-ready server answers without authentication, so it also hides non-critical errors
  redactForNotReadyServer?: boolean;
}

const REDACTED_TASK_ERROR =
  'Check reported a problem. Log in, or check the server logs, for details.';

// Tasks gather their data with the service account, so no route returns it to the caller.
// The not-ready server keeps the error only for enabled critical tasks, which the
// troubleshooting page needs to explain why the dashboard cannot start.
const toResponseTasks = (tasks: TaskInfo[], redactErrors?: boolean) =>
  tasks.map(({ data, ...task }) =>
    redactErrors && task.error && !(task.enabled && task.critical)
      ? { ...task, error: REDACTED_TASK_ERROR }
      : task
  );

interface ResponseHandler {
  ok: ResponseType;
  badRequest: ResponseType;
  internalError: ResponseType;
}

function createAdapterHandler(
  fn: (context: {}, request: Request, response: ResponseHandler) => Lifecycle.ReturnValue
): Lifecycle.Method {
  return function (request: Request, h: ResponseToolkit) {
    const context = {};
    const response = {
      ok: ({ body }: { body: any }) => {
        return h.response(body).type('application/json').code(200);
      },
      badRequest: ({ body }: { body: any }) => {
        return h.response(body).type('application/json').code(400);
      },
      internalError: ({ body }: { body: any }) => {
        return h.response(body).type('application/json').code(503);
      },
    };
    return fn(context, request, response);
  };
}

function validateRoute(validation?: {
  query?: { validate?: (value: any) => Readonly<{ name?: string | undefined }> | undefined };
}) {
  return function (fn: (...params: any[]) => void) {
    return function (...args: any[]) {
      const [_, request, response] = args;
      if (validation && validation.query) {
        try {
          validation!.query!.validate!(request.query);
        } catch (err) {
          return response.badRequest({ body: { error: err.message } });
        }
      }
      return fn(...args);
    };
  };
}

async function handlerGetConfig(
  this: InjectedProps,
  _context: any,
  _request: Request,
  response: ResponseHandler
) {
  try {
    this.logger.debug('Getting health check config');

    return response.ok({
      body: this.healthcheck.getConfig(),
    });
  } catch (error) {
    return response.internalError({
      body: {
        message: `Error getting the health check config: ${error.message}`,
      },
    });
  }
}

async function handlerGetTasks(
  this: InjectedProps,
  _context: any,
  request: Request,
  response: ResponseHandler
) {
  try {
    const tasksNames = request.query.name ? getTaskList(request.query.name as string) : undefined;

    this.logger.debug(`Getting health check tasks related to internal scope`);

    const tasksData = this.healthcheck.getChecksInfo(tasksNames);

    this.logger.debug(
      `Healthcheck tasks related to internal scope: [${[...tasksData]
        .map(({ name }) => name)
        .join(', ')}]`
    );

    return response.ok({
      body: {
        message: 'Task information was returned.',
        tasks: toResponseTasks(tasksData, this.redactForNotReadyServer),
      },
    });
  } catch (error) {
    return response.internalError({
      body: {
        message: `Error getting the internal healthcheck tasks: ${error.message}`,
      },
    });
  }
}

async function handlerRunTasks(
  this: InjectedProps,
  _context: any,
  request: Request,
  response: ResponseHandler
) {
  try {
    this.logger.debug(`Running healthcheck tasks related to internal scope`);
    // Sort and dedupe so reordered or repeated names share the same in-flight run
    const tasksNames = request.query.name
      ? [...new Set(getTaskList(request.query.name as string))].sort()
      : undefined;

    let tasks;
    try {
      const results = await this.healthcheck.runInternal(tasksNames);
      tasks = results.checks;
    } catch (err) {
      tasks = this.healthcheck.getChecksInfo(tasksNames);
    }

    this.logger.info('Healthcheck tasks related to internal scope were executed');

    return response.ok({
      body: {
        message: 'Task information was returned.',
        tasks: toResponseTasks(tasks, this.redactForNotReadyServer),
      },
    });
  } catch (error) {
    return response.internalError({
      body: {
        message: `Error running the internal healthcheck tasks: ${error.message}`,
      },
    });
  }
}

export function addRoutesReadyServer(
  router: any,
  { healthcheck, logger }: { healthcheck: any; logger: any }
) {
  const validateTaskList = schema.maybe(
    schema.string({
      validate(value: string) {
        const tasks = healthcheck.getAll();
        const requestTasks = getTaskList(value);
        const invalidTasks = requestTasks.filter((requestTask) =>
          tasks.every(({ name }: { name: string }) => requestTask !== name)
        );

        if (invalidTasks.length > 0) {
          return `Invalid tasks: ${invalidTasks.join(', ')}`;
        }

        return undefined;
      },
    })
  );

  // Get configuration
  router.get(
    {
      path: '/config',
      validate: false,
    },
    handlerGetConfig.bind({ healthcheck, logger })
  );

  // Get the status of internal health check tasks
  router.get(
    {
      path: '/internal',
      validate: {
        query: schema.maybe(
          schema.object({
            name: validateTaskList,
          })
        ),
      },
    },
    handlerGetTasks.bind({ healthcheck, logger })
  );

  // Under discussion whether to leave or remove the option to run the checks.
  // Run the internal health check tasks
  // router.post(
  //   {
  //     path: '/internal',
  //     validate: {
  //       query: schema.maybe(
  //         schema.object({
  //           name: validateTaskList,
  //         })
  //       ),
  //     },
  //   },
  //   handlerRunTasks.bind({ healthcheck, logger })
  // );
}

// Routers not-ready server
export function addRoutesNotReadyServer(
  server: Server,
  { healthcheck, logger }: { healthcheck: any; logger: any }
) {
  const validateTaskList = schema.maybe(
    schema.string({
      validate(value: string) {
        const tasks = healthcheck.getAll();
        const requestTasks = getTaskList(value);
        const invalidTasks = requestTasks.filter((requestTask) =>
          tasks.every(({ name }: { name: string }) => requestTask !== name)
        );

        if (invalidTasks.length > 0) {
          return `Invalid tasks: ${invalidTasks.join(', ')}`;
        }

        return;
      },
    })
  );

  // Get configuration
  server.route({
    path: '/api/healthcheck/config',
    method: 'get',
    handler: createAdapterHandler(handlerGetConfig.bind({ healthcheck, logger })),
  });

  // Get the status of internal health check tasks
  server.route({
    path: '/api/healthcheck/internal',
    method: 'get',
    handler: createAdapterHandler(
      validateRoute({
        query: schema.maybe(
          schema.object({
            name: validateTaskList,
          })
        ),
      })(handlerGetTasks.bind({ healthcheck, logger, redactForNotReadyServer: true }))
    ),
  });

  // Run the internal health check tasks. Unauthenticated, so it only runs the enabled critical
  // tasks named in the request, which is what the troubleshooting page retries.
  server.route({
    path: '/api/healthcheck/internal',
    method: 'post',
    handler: createAdapterHandler(
      validateRoute({
        query: schema.object({
          name: schema.string({
            validate(value: string) {
              // enabled and critical are set in HealthCheck.start(), so every request gets a
              // 400 until then
              const runnableTasks = healthcheck
                .getAll()
                .filter(({ enabled, critical }: TaskInfo) => enabled && critical)
                .map(({ name }: TaskInfo) => name);
              const invalidTasks = getTaskList(value).filter(
                (requestTask) => !runnableTasks.includes(requestTask)
              );

              if (invalidTasks.length > 0) {
                return `Tasks not allowed to run: ${invalidTasks.join(', ')}`;
              }

              return;
            },
          }),
        }),
      })(handlerRunTasks.bind({ healthcheck, logger, redactForNotReadyServer: true }))
    ),
  });
}
