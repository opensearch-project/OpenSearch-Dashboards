/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { INDEX_WITH_TIME_1, DATASOURCE_NAME } from '../../../../../../utils/apps/constants';
import {
  getRandomizedWorkspaceName,
  getRandomizedDatasetId,
} from '../../../../../../utils/apps/explore/shared';
import {
  prepareTestSuite,
  createWorkspaceAndDatasetUsingEndpoint,
} from '../../../../../../utils/helpers';

const workspaceName = getRandomizedWorkspaceName();
const datasetId = getRandomizedDatasetId();

// Starts at the first day of the test data (2020 to 2023) so the data stays in range as time
// passes. The end, "now", is relative: it is what a refresh has to move forward.
const TIME_RANGE = "(from:'2020-01-01T00:00:00.000Z',to:now)";

/**
 * Reads the x-axis max of the first Explore chart on the page from the ECharts spec that
 * the chart was last rendered with. The chart is drawn on a canvas, so the axis cannot be
 * read from the DOM. With "Show full time range" on (the default for line charts), this is
 * the resolved end of the dashboard time range.
 */
const readXAxisMax = (chartContainer) => {
  const fiberKey = Object.keys(chartContainer).find((key) => key.startsWith('__reactFiber$'));
  const fiber = chartContainer[fiberKey];
  // React keeps two copies of each fiber; take the newest render from either copy.
  const maxes = [fiber, fiber && fiber.alternate].map((start) => {
    for (let node = start; node; node = node.return) {
      const spec = node.memoizedProps && node.memoizedProps.spec;
      if (spec) {
        const xAxis = Array.isArray(spec.xAxis) ? spec.xAxis[0] : spec.xAxis;
        return xAxis && xAxis.max ? Date.parse(xAxis.max) : NaN;
      }
    }
    return NaN;
  });
  return Math.max(...maxes.filter((max) => !Number.isNaN(max)));
};

const chartContainer = () => cy.get('[_echarts_instance_]', { timeout: 30000 }).first();

const createLineChartOnNewDashboard = (dashboardName, exploreName) => {
  cy.explore.createVisualizationWithQuery(
    `source=${INDEX_WITH_TIME_1}* | stats count() by span(timestamp, 1M)`,
    'line',
    `${INDEX_WITH_TIME_1}*`
  );

  cy.getElementByTestId('addToDashboardButton').should('be.visible').click();
  cy.getElementByTestId('saveToNewDashboardRadio').should('be.visible').click();
  cy.get('input[placeholder="Enter dashboard name"]').should('be.visible').type(dashboardName);
  cy.get('input[placeholder="Enter save search name"]').should('be.visible').type(exploreName);
  cy.getElementByTestId('saveToDashboardConfirmButton').should('be.visible').click();

  return cy
    .getElementByTestId('addToNewDashboardSuccessToast')
    .contains('View Dashboard')
    .should('have.attr', 'href');
};

export const runRefreshTimeAxisInDashboardTests = () => {
  describe('Explore chart time axis on dashboard refresh', () => {
    before(() => {
      cy.osd.setupEnvAndGetDataSource(DATASOURCE_NAME);

      createWorkspaceAndDatasetUsingEndpoint(
        DATASOURCE_NAME,
        workspaceName,
        datasetId,
        `${INDEX_WITH_TIME_1}*`,
        'timestamp', // timestampField
        'logs', // signalType
        ['use-case-observability'] // features
      );

      cy.osd.navigateToWorkSpaceSpecificPage({
        workspaceName: workspaceName,
        page: 'explore/logs',
        isEnhancement: true,
      });
    });

    after(() => {
      cy.osd.cleanupWorkspaceAndDataSourceAndIndices(workspaceName, [INDEX_WITH_TIME_1]);
    });

    it('moves the time axis forward when the dashboard is refreshed with a relative time range', () => {
      createLineChartOnNewDashboard('Refresh Time Axis Dashboard', 'Refresh Time Axis Line').then(
        (href) => {
          // Open the dashboard with a range ending at "now", not the absolute one Explore used.
          const dashboardUrl = `${href.split('?')[0]}?_g=(filters:!(),time:${TIME_RANGE})`;
          cy.visit(dashboardUrl);
        }
      );

      cy.getElementByTestId('dashboardPanelTitle')
        .contains('Refresh Time Axis Line')
        .should('exist');
      cy.osd.waitForLoader(true);

      // The axis ends at "now" as resolved when the panel first loaded.
      chartContainer()
        .should(($el) => {
          const max = readXAxisMax($el[0]);
          expect(max, 'x-axis max on load').to.be.within(Date.now() - 5 * 60 * 1000, Date.now());
        })
        .then(($el) => {
          const maxOnLoad = readXAxisMax($el[0]);

          // Let time pass, then refresh without reloading the page.
          cy.wait(3000);
          cy.getElementByTestId('querySubmitButton').click();
          cy.osd.waitForLoader(true);

          // The axis must end at the newly resolved "now", not the one from the first load.
          chartContainer().should(($refreshed) => {
            expect(readXAxisMax($refreshed[0]), 'x-axis max after refresh').to.be.greaterThan(
              maxOnLoad
            );
          });
        });
    });
  });
};

prepareTestSuite('Refresh time axis in dashboard', runRefreshTimeAxisInDashboardTests);
