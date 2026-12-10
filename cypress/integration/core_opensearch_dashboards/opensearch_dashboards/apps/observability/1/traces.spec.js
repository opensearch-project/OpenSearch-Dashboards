/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  DATASOURCE_NAME,
  TRACE_INDEX_PATTERN,
  TRACE_TIME_FIELD,
  LOG_INDEX_PATTERN,
  LOG_TIME_FIELD,
} from '../../../../../../utils/apps/explore/constants';
import { logsReferencingTraceFields, traceFields } from '../../../../../../utils/constants';
import {
  getRandomizedWorkspaceName,
  getRandomizedDatasetId,
} from '../../../../../../utils/apps/explore/shared';
import {
  prepareTestSuite,
  createDatasetWithEndpoint,
  createWorkspaceWithDatasource,
} from '../../../../../../utils/helpers';
import { verifyMonacoEditorContent } from '../../../../../../utils/apps/explore/autocomplete';

const workspaceName = getRandomizedWorkspaceName();
const logDatasetId = getRandomizedDatasetId();
const traceDatasetId = getRandomizedDatasetId();

const traceTestSuite = () => {
  let traceUrl;
  before(() => {
    cy.osd.setupEnvAndGetDataSource(DATASOURCE_NAME);

    // Create the workspace
    createWorkspaceWithDatasource(DATASOURCE_NAME, workspaceName, ['use-case-observability']);

    // Create log dataset first with schema mappings for correlation
    createDatasetWithEndpoint(DATASOURCE_NAME, workspaceName, logDatasetId, {
      title: LOG_INDEX_PATTERN,
      signalType: 'logs',
      timestamp: LOG_TIME_FIELD,
      fields: logsReferencingTraceFields,
      schemaMappings:
        '{"otelLogs":{"timestamp":"time","traceId":"traceId","spanId":"spanId","serviceName":"resource.attributes.service.name"}}',
    });

    // Create trace dataset second
    createDatasetWithEndpoint(DATASOURCE_NAME, workspaceName, traceDatasetId, {
      title: TRACE_INDEX_PATTERN,
      signalType: 'traces',
      timestamp: TRACE_TIME_FIELD,
      fields: traceFields,
    });

    // Get the trace dataset ID from alias and navigate to Dataset Page
    cy.get(`@${traceDatasetId}:DATASET_ID`).then((traceDatasetSavedObjectId) => {
      cy.log(`Using trace dataset ID: ${traceDatasetSavedObjectId}`);

      cy.osd.navigateToWorkSpaceSpecificPage({
        workspaceName: workspaceName,
        page: `datasets/patterns/${traceDatasetSavedObjectId}`,
        isEnhancement: true,
      });
    });

    // Navigate to correlated datasets tab
    cy.getElementByTestId('tab-correlatedDatasets').click();
    // Wait for tab to load
    cy.get('[data-test-subj="globalLoadingIndicator"]').should('not.exist');

    cy.get('[data-test-subj="createCorrelationButton"]').click();

    // Wait for correlation dialog to be ready
    cy.get('[data-test-subj="comboBoxInput"]').should('be.visible');
    cy.get('[data-test-subj="globalLoadingIndicator"]').should('not.exist');

    cy.get('[data-test-subj="comboBoxInput"]').click();

    // Wait for dropdown options to load and be visible
    cy.get('[data-test-subj="globalLoadingIndicator"]').should('not.exist');
    cy.get(`[title*="${LOG_INDEX_PATTERN}"]`).should('be.visible');
    cy.get(`[title*="${LOG_INDEX_PATTERN}"]`).click();

    // Wait for selection to be processed and save button to be enabled
    cy.get('[data-test-subj="globalLoadingIndicator"]').should('not.exist');
    cy.getElementByTestId('saveCorrelationButton')
      .should('be.visible')
      .and('not.be.disabled')
      .click();

    // Wait for save operation to complete
    cy.get('[data-test-subj="globalLoadingIndicator"]').should('not.exist');
    cy.get('.euiTableCellContent').should('contain.text', 'Trace-to-logs');

    cy.window().then((win) => {
      win.localStorage.setItem('hasSeenInfoBox_PPL', true);
    });
  });

  after(() => {
    cy.osd.cleanupWorkspaceAndDataSourceAndIndices(workspaceName);
  });

  describe('Traces Test', () => {
    beforeEach(() => {
      // Clear the explore URL state from sessionStorage to prevent logs column settings
      // from persisting to traces page during test execution.
      cy.window().then((win) => {
        const workspaceKey = Object.keys(win.sessionStorage).find((key) =>
          key.includes(':explore')
        );
        if (workspaceKey) {
          win.sessionStorage.removeItem(workspaceKey);
        }
      });

      cy.osd.navigateToWorkSpaceSpecificPage({
        workspaceName: workspaceName,
        page: 'explore/traces',
        isEnhancement: true,
      });
      cy.get('[data-test-subj="globalLoadingIndicator"]').should('not.exist');
      cy.explore.setTopNavDate('Aug 1, 2025 @ 00:00:00.000', 'Sep 25, 2025 @ 00:00:00.000');
    });

    it('should have default columns on landing page', () => {
      // Time field
      cy.getElementByTestId('docTableHeader-endTime').should('exist');
      cy.getElementByTestId('docTableHeader-spanId').should('exist');
      cy.getElementByTestId('docTableHeader-status.code').should('exist');
      cy.getElementByTestId('docTableHeader-attributes.http.status_code').should('exist');
      cy.getElementByTestId('docTableHeader-resource.attributes.service.name').should('exist');
      cy.getElementByTestId('docTableHeader-name').should('exist');
      cy.getElementByTestId('docTableHeader-durationInNanos').should('exist');
    });

    it('should have correct tabs', () => {
      cy.getElementByTestId('exploreTabs').contains('.euiTab__content', 'Spans').should('exist');
      cy.getElementByTestId('exploreTabs')
        .find('.euiTab__content', 'Visualization')
        .should('exist');
      // Statistics is where an aggregation (e.g. from the query builder) is shown.
      cy.getElementByTestId('exploreTabs')
        .contains('.euiTab__content', 'Statistics')
        .should('exist');
      cy.getElementByTestId('exploreTabs').find('.euiTab__content').should('have.length', 3);
    });

    describe('query builder', () => {
      // The scope and root controls are dropdowns: open one, then pick its option.
      const pickScope = (id, suffix = '') => {
        cy.getElementByTestId(`pplBuilderScopeButton${suffix}`).click();
        cy.getElementByTestId(`pplBuilderScope${suffix}-${id}`).should('be.visible').click();
      };
      const pickRoots = (only) => {
        cy.getElementByTestId('pplBuilderStructuralButton').click();
        cy.getElementByTestId(
          only ? 'pplBuilderStructuralToggle' : 'pplBuilderStructuralToggleOff'
        ).click();
      };

      const switchToBuilder = () => {
        cy.getElementByTestId('pplBuilderModeToggle-builder').should('not.be.disabled').click();
        cy.getElementByTestId('pplBuilder').should('be.visible');
      };

      it('toggles between Code and Builder', () => {
        cy.getElementByTestId('exploreQueryPanelEditor').should('be.visible');
        cy.getElementByTestId('pplBuilder').should('not.exist');

        switchToBuilder();
        cy.getElementByTestId('exploreQueryPanelEditor').should('not.exist');

        cy.getElementByTestId('pplBuilderModeToggle-code').click();
        cy.getElementByTestId('exploreQueryPanelEditor').should('be.visible');
        cy.getElementByTestId('pplBuilder').should('not.exist');
      });

      it('adds a Where filter and runs it', () => {
        switchToBuilder();
        cy.getElementByTestId('pplBuilderAddFilter').click();
        cy.getElementByTestId('pplBuilderFilterFieldOption-status.code')
          .should('be.visible')
          .click();
        cy.getElementByTestId('pplBuilderFilterChip-0').should('be.visible');
        cy.getElementByTestId('pplBuilderFilterValue-0').should('be.visible').type('2');
        cy.getElementByTestId('exploreQueryExecutionButton').click();
        cy.osd.verifyResultsCount(2);
      });

      it('turns root spans only on and off, apart from the span kind', () => {
        switchToBuilder();
        pickScope('server');
        pickRoots(true);
        // The controls stand for the filters, so they are not shown again as chips.
        cy.getElementByTestId('pplBuilderFilterChip-0').should('not.exist');
        cy.getElementByTestId('pplBuilderModeToggle-code').click();
        verifyMonacoEditorContent("`parentSpanId` = ''");
        verifyMonacoEditorContent("`kind` = 'SPAN_KIND_SERVER'");
        cy.getElementByTestId('pplBuilderModeToggle-builder').should('not.be.disabled').click();
        pickRoots(false);
        pickScope('all');
        cy.getElementByTestId('pplBuilderModeToggle-code').click();
        cy.getElementByTestId('exploreQueryPanelEditor')
          .find('.view-line')
          .should('not.contain.text', 'parentSpanId');
      });

      it('offers a scope for each span kind', () => {
        switchToBuilder();
        cy.getElementByTestId('pplBuilderScopeButton').click();
        ['server', 'client', 'producer', 'consumer', 'internal'].forEach((kind) =>
          cy.getElementByTestId(`pplBuilderScope-${kind}`).should('exist')
        );
        cy.getElementByTestId('pplBuilderScope-server').click();
        cy.getElementByTestId('pplBuilderModeToggle-code').click();
        verifyMonacoEditorContent("`kind` = 'SPAN_KIND_SERVER'");
      });

      it('picks a status in the Status row and runs it', () => {
        switchToBuilder();
        cy.getElementByTestId('pplBuilderPinnedButton-status').click();
        cy.getElementByTestId('pplBuilderPinnedOption-status-2').should('be.visible').click();
        cy.get('body').type('{esc}');
        cy.getElementByTestId('pplBuilderPinnedButton-status').should('contain.text', 'Error');
        cy.getElementByTestId('exploreQueryExecutionButton').click();
        cy.osd.verifyResultsCount(2);
        cy.getElementByTestId('pplBuilderModeToggle-code').click();
        verifyMonacoEditorContent('`status.code` = 2');
      });

      it('collapses to a summary after a run, and opens again when the summary is clicked', () => {
        switchToBuilder();
        cy.getElementByTestId('pplBuilderPinnedButton-status').click();
        cy.getElementByTestId('pplBuilderPinnedOption-status-2').should('be.visible').click();
        cy.get('body').type('{esc}');
        cy.getElementByTestId('exploreQueryExecutionButton').click();
        cy.getElementByTestId('pplBuilderCollapsed').should('be.visible');
        cy.getElementByTestId('pplBuilderSummaryWhere').should('contain.text', 'Error');
        cy.getElementByTestId('pplBuilderCollapsed').click();
        cy.getElementByTestId('pplBuilderCollapsed').should('not.exist');
        cy.getElementByTestId('pplBuilderPinnedButton-status').should('contain.text', 'Error');
      });

      it('clears every row with Clear all', () => {
        switchToBuilder();
        cy.getElementByTestId('pplBuilderClearAll').should('be.disabled');
        cy.getElementByTestId('pplBuilderPinnedButton-status').click();
        cy.getElementByTestId('pplBuilderPinnedOption-status-2').should('be.visible').click();
        cy.get('body').type('{esc}');
        cy.getElementByTestId('pplBuilderClearAll').should('not.be.disabled').click();
        cy.getElementByTestId('pplBuilderPinnedButton-status').should('contain.text', 'Any');
        cy.getElementByTestId('pplBuilderClearAll').should('be.disabled');
      });

      // Picks the first value a pinned dropdown offers, and returns its text.
      const pickFirstPinnedValue = (id) => {
        cy.getElementByTestId(`pplBuilderPinnedButton-${id}`).click();
        return cy
          .get(`[data-test-subj^="pplBuilderPinnedOption-${id}-"]`)
          .first()
          .should('be.visible')
          .then(($option) => {
            const text = $option.text().trim();
            cy.wrap($option).click();
            cy.get('body').type('{esc}');
            return cy.wrap(text);
          });
      };

      const expectSomeResults = () =>
        cy
          .getElementByTestId('discoverQueryRowsCount')
          .scrollIntoView()
          .should('be.visible')
          .invoke('text')
          .should('match', /^[1-9]/);

      it('picks a service from the values in the data and runs it', () => {
        switchToBuilder();
        pickFirstPinnedValue('service').then((service) => {
          cy.getElementByTestId('pplBuilderFilterChip-0').should('not.exist');
          cy.getElementByTestId('exploreQueryExecutionButton').click();
          expectSomeResults();
          cy.getElementByTestId('pplBuilderModeToggle-code').click();
          verifyMonacoEditorContent(`\`resource.attributes.service.name\` = '${service}'`);
        });
      });

      it('picks a span name from the values in the data and runs it', () => {
        switchToBuilder();
        pickFirstPinnedValue('spanName').then((name) => {
          cy.getElementByTestId('exploreQueryExecutionButton').click();
          expectSomeResults();
          cy.getElementByTestId('pplBuilderModeToggle-code').click();
          verifyMonacoEditorContent(`\`name\` = '${name}'`);
        });
      });

      it('has Service, Span name and Status in one row', () => {
        switchToBuilder();
        ['service', 'spanName', 'status'].forEach((id) =>
          cy.getElementByTestId(`pplBuilderPinned-${id}`).should('be.visible')
        );
      });

      it('puts Where below the buttons, so they stay put as filters are added', () => {
        switchToBuilder();
        cy.getElementByTestId('pplBuilderQuickFilters').then(($button) => {
          const before = $button[0].getBoundingClientRect().top;
          cy.getElementByTestId('pplBuilderQuickFilters').click();
          cy.getElementByTestId('pplBuilderQuickFilterOption-failedRequests').click();
          cy.getElementByTestId('pplBuilderQuickFilterOption-throttled').click();
          cy.get('body').type('{esc}');
          cy.getElementByTestId('pplBuilderWhere').should('be.visible');
          cy.getElementByTestId('pplBuilderQuickFilters').then(($after) => {
            expect($after[0].getBoundingClientRect().top).to.equal(before);
          });
          // Where is the row under the buttons.
          cy.getElementByTestId('pplBuilderWhere').then(($where) => {
            expect($where[0].getBoundingClientRect().top).to.be.greaterThan(before);
          });
        });
      });

      it('has Failed requests count an error status as well as an HTTP 5xx, and Errors and faults a 4xx too', () => {
        switchToBuilder();
        cy.getElementByTestId('pplBuilderQuickFilters').click();
        cy.getElementByTestId('pplBuilderQuickFilterOption-failedRequests').click();
        cy.get('body').type('{esc}');
        cy.getElementByTestId('pplBuilderModeToggle-code').click();
        verifyMonacoEditorContent('`status.code` = 2 OR');
        verifyMonacoEditorContent('>= 500');
        switchToBuilder();
        cy.getElementByTestId('pplBuilderQuickFilters').click();
        cy.getElementByTestId('pplBuilderQuickFilterOption-failedRequests').click();
        cy.getElementByTestId('pplBuilderQuickFilterOption-httpErrors').click();
        cy.get('body').type('{esc}');
        cy.getElementByTestId('pplBuilderModeToggle-code').click();
        verifyMonacoEditorContent('`status.code` = 2 OR');
        verifyMonacoEditorContent('>= 400');
      });

      it('takes a quick filter out when it is picked again', () => {
        switchToBuilder();
        cy.getElementByTestId('pplBuilderQuickFilters').click();
        cy.getElementByTestId('pplBuilderQuickFilterOption-serverErrors').click();
        // One chip with the preset's name; the conditions it writes get no chips of their own.
        cy.getElementByTestId('pplBuilderQuickChip-serverErrors').should('be.visible');
        cy.getElementByTestId('pplBuilderFilterChip-0').should('not.exist');
        // It is an ordinary filter on the HTTP status: 500 up to, not including, 600.
        cy.getElementByTestId('pplBuilderModeToggle-code').click();
        verifyMonacoEditorContent('>= 500');
        verifyMonacoEditorContent('< 600');
        switchToBuilder();
        cy.getElementByTestId('pplBuilderQuickFilters').click();
        cy.getElementByTestId('pplBuilderQuickFilterOption-serverErrors').click();
        cy.getElementByTestId('pplBuilderQuickChip-serverErrors').should('not.exist');
      });

      it('offers latency metrics and groups them by service', () => {
        switchToBuilder();
        cy.getElementByTestId('pplBuilderAddAggregation').click();
        cy.getElementByTestId('pplBuilderAddAggregationOption-p95Latency')
          .should('be.visible')
          .click();
        cy.getElementByTestId('pplBuilderAddGroupBy').click();
        cy.getElementByTestId('pplBuilderFieldOption-resource.attributes.service.name')
          .should('be.visible')
          .click();
        cy.get('body').type('{esc}');
        cy.getElementByTestId('pplBuilderModeToggle-code').click();
        verifyMonacoEditorContent('| eval duration_ms = durationInNanos / 1000000.0');
        verifyMonacoEditorContent(
          '| stats percentile(duration_ms, 95) as p95_latency_ms by resource.attributes.service.name'
        );
      });

      it('routes an aggregation to Statistics and keeps the span charts', () => {
        // A plain span query shows the request / error / latency charts.
        cy.getElementByTestId('dscChartWrapper').should('exist');

        switchToBuilder();
        cy.getElementByTestId('pplBuilderAddAggregation').click();
        cy.getElementByTestId('pplBuilderAddAggregationOption-count').should('be.visible').click();
        cy.getElementByTestId('pplBuilderAgg-0').should('be.visible');
        cy.getElementByTestId('pplBuilderModeToggle-code').click();
        verifyMonacoEditorContent('| stats count()');
        switchToBuilder();
        cy.getElementByTestId('exploreQueryExecutionButton').click();

        cy.getElementByTestId('exploreTabs')
          .find('.euiTab-isSelected .euiTab__content')
          .should('contain.text', 'Statistics');
        // Statistics holds the aggregate: a count column with a number in it.
        cy.getElementByTestId('exploreTabs').should('be.visible');
        cy.contains('count()').should('be.visible');
        // The charts still describe the spans the aggregation is over.
        cy.getElementByTestId('dscChartWrapper').should('exist');

        // The run folded the builder to its summary: open it, then drop the aggregation, which
        // brings the Spans tab and its charts back.
        cy.getElementByTestId('pplBuilderCollapsed').should('be.visible').click();
        cy.getElementByTestId('pplBuilderRemoveAgg-0').click();
        cy.getElementByTestId('exploreQueryExecutionButton').click();
        cy.getElementByTestId('exploreTabs')
          .find('.euiTab-isSelected .euiTab__content')
          .should('contain.text', 'Spans');
        cy.getElementByTestId('dscChartWrapper').should('exist');
      });
    });

    it('faceted fields should be present and working', () => {
      cy.getElementByTestId('exploreSideBarFieldGroupButton')
        .contains('.euiButtonEmpty__text', 'Faceted fields')
        .should('exist');
      cy.getElementByTestId('exploreSidebarFacetValue')
        .find('[data-test-subj="fieldToggle-2"][aria-label="Filter for 2"]')
        .click();
      verifyMonacoEditorContent(`| WHERE \`status.code\` = 2`);
      cy.getElementByTestId('exploreQueryExecutionButton').click();
      cy.osd.verifyResultsCount(2);
    });

    it('Clicking a span entry opens the trace flyout', () => {
      cy.explore.setQueryEditor("| WHERE spanId = '58f52f0436530c7c'");
      cy.osd.verifyResultsCount(1);
      cy.get('[data-test-subj="globalLoadingIndicator"]').should('not.exist');
      cy.getElementByTestId('traceFlyoutButton').first().click();

      // Verify flyout header
      cy.getElementByTestId('traceFlyout').should(
        'include.text',
        'pet-clinic-frontend-java: GET /api/payments/owners/{ownerId}/pets/{petId}'
      );

      cy.getElementByTestId('traceFlyout').within(() => {
        // Verify Timeline tab is active by default
        cy.get('button[role="tab"][aria-selected="true"]').should('contain', 'Timeline');

        // Check for span hierarchy table
        cy.getElementByTestId('span-hierarchy-table').should('be.visible');

        // Wait for Related logs tab to appear (PPL request needs time to load)
        cy.get('button[role="tab"]', { timeout: 10000 }).should('contain', 'Related logs');

        // Verify Related logs tab shows up with badge count
        cy.get('button[role="tab"]:contains("Related logs")')
          .should('be.visible')
          .within(() => {
            // Check for badge with count (should show number of related logs)
            cy.get('.euiBadge').should('be.visible');
            cy.get('.euiBadge__text').should('exist');
          });

        cy.get('button[role="tab"]:contains("Related logs")').click();

        cy.get('button[role="tab"]:contains("Related logs")').should(
          'have.attr',
          'aria-selected',
          'true'
        );

        // Verify the correlated dataset information appears
        cy.get('.euiFlexGroup').should('contain.text', 'Dataset:');
        cy.get('.euiFlexGroup').should('contain.text', LOG_INDEX_PATTERN);
      });

      // Get Trace Details link
      cy.getElementByTestId('traceDetailsLink').should('have.prop', 'href');
      cy.getElementByTestId('traceDetailsLink').then(function ($a) {
        traceUrl = $a.prop('href');
        cy.log(`Captured trace URL: ${traceUrl}`);
      });
    });
  });

  describe('Trace Details Interactive Tests', () => {
    beforeEach(() => {
      cy.visit(traceUrl);
      cy.osd.waitForLoader(true);
    });

    describe('Page Load and Structure', () => {
      it('should load trace details page with correct structure', () => {
        // Wait for page to load
        cy.get('[data-test-subj="globalLoadingIndicator"]').should('not.exist');

        // Verify page loads with trace ID in badge
        cy.url().should('include', 'traceDetails');
        cy.get('.euiBadge')
          .contains('Trace ID: 68b0ad76fc05c5a5f5e3738d42b8a735')
          .should('be.visible');

        // Verify Timeline tab is active by default
        cy.get('button[role="tab"][aria-selected="true"]').should('contain', 'Timeline');

        // Verify main panels are visible
        cy.getElementByTestId('span-detail-panel').should('be.visible');

        // Check for span hierarchy table
        cy.getElementByTestId('span-hierarchy-table').should('be.visible');

        // Verify right panel span information is visible
        cy.contains('Service identifier').should('be.visible');
        cy.contains('Span ID').should('be.visible');
      });

      it('should display correct trace information in breadcrumb', () => {
        // Wait for page to load
        cy.get('[data-test-subj="globalLoadingIndicator"]').should('not.exist');

        // verify that we are on the Trace Details page by checking the trace ID badge
        cy.get('.euiBadge')
          .contains('Trace ID: 68b0ad76fc05c5a5f5e3738d42b8a735')
          .should('be.visible');
      });
    });

    describe('Span Hierarchy Table Interactions', () => {
      it('should display span hierarchy table with span rows', () => {
        // Wait for the main span detail panel to be visible first
        cy.getElementByTestId('span-detail-panel', { timeout: 15000 }).should('be.visible');

        // Wait for span hierarchy table to load
        cy.getElementByTestId('span-hierarchy-table', { timeout: 15000 }).should('be.visible');
        cy.getElementByTestId('custom-data-grid', { timeout: 10000 }).should('be.visible');

        // Look for span rows in the data grid
        cy.getElementByTestId('custom-data-grid')
          .find('[data-test-subj="dataGridRowCell"]')
          .should('have.length.greaterThan', 0);

        // Verify the table has the expected structure
        cy.getElementByTestId('span-hierarchy-table').within(() => {
          // Check for span column header
          cy.get('[data-test-subj="dataGridHeaderCell-span"]').should('contain.text', 'Span');

          // Check for timeline column header
          cy.get('[data-test-subj="dataGridHeaderCell-timeline"]').should('be.visible');

          // Duration now renders inline at each bar's trailing edge, so there is
          // no separate Duration column; assert the inline duration is present.
          cy.get('[data-test-subj="dataGridHeaderCell-durationInNanos"]').should('not.exist');
          cy.get('[data-test-subj="timeline-bar-duration"]').should('exist');

          // Check for service names in span cells (first column)
          cy.get('.euiDataGridRowCell--firstColumn').should(
            'contain.text',
            'customers-service-java'
          );
          cy.get('.euiDataGridRowCell--firstColumn').should(
            'contain.text',
            'pet-clinic-frontend-java'
          );
        });
      });

      it('should show expand/collapse functionality for span hierarchy', () => {
        // Wait for the main span detail panel
        cy.getElementByTestId('span-detail-panel', { timeout: 15000 }).should('be.visible');

        // Find the span hierarchy table
        cy.getElementByTestId('span-hierarchy-table', { timeout: 15000 }).should('be.visible');

        // Check for expand all button
        cy.getElementByTestId('treeExpandAll').should('be.visible');

        // Check for collapse all button
        cy.getElementByTestId('treeCollapseAll').should('be.visible');

        // Test collapse all functionality
        cy.getElementByTestId('treeCollapseAll').click();

        // Wait a moment for the collapse to take effect
        cy.wait(500);

        // Test expand all functionality
        cy.getElementByTestId('treeExpandAll').click();

        // Wait a moment for the expand to take effect
        cy.wait(500);

        // Verify expand arrows are present for parent spans
        cy.getElementByTestId('treeViewExpandArrow').should('exist');
      });

      it('should handle span row clicking and update right panel', () => {
        // Wait for the main span detail panel
        cy.getElementByTestId('span-detail-panel', { timeout: 15000 }).should('be.visible');

        // Store initial URL to compare later
        let initialUrl;
        cy.url().then((url) => {
          initialUrl = url;
        });

        // Find and click on a span row
        cy.getElementByTestId('span-hierarchy-table')
          .find('[data-test-subj^="span-hierarchy-row-"]')
          .first()
          .click({ force: true });

        // Wait for URL to update (indicating span selection changed)
        cy.url().should('not.equal', initialUrl);

        // Verify URL contains spanId parameter
        cy.url().should('include', 'spanId');
      });

      it('should highlight selected span in hierarchy table', () => {
        // Wait for the main span detail panel
        cy.getElementByTestId('span-detail-panel', { timeout: 15000 }).should('be.visible');

        // Find and click on a span row
        cy.getElementByTestId('span-hierarchy-table')
          .find('[data-test-subj^="span-hierarchy-row-"]')
          .eq(1)
          .click({ force: true });

        // Verify URL updates (indicating span selection)
        cy.url().should('include', 'spanId');

        // The selected span row should have different styling
        cy.get('.exploreSpanDetailTable__selectedRow').should('exist');

        // Verify the URL parameter matches what we expect
        cy.url().then((url) => {
          const spanIdMatch = url.match(/spanId:([^,)]+)/);
          expect(spanIdMatch).to.not.be.null;
        });
      });
    });

    describe('Right Panel Updates', () => {
      it('should update span details when different spans are clicked', () => {
        // Wait for the main span detail panel
        cy.getElementByTestId('span-detail-panel', { timeout: 15000 }).should('be.visible');

        // Store initial URL
        let firstUrl;
        cy.url().then((url) => {
          firstUrl = url;
        });

        // Click first span row
        cy.getElementByTestId('span-hierarchy-table')
          .find('[data-test-subj^="span-hierarchy-row-"]')
          .first()
          .click({ force: true });

        // Click second span row and verify URL changes (indicating different span selected)
        cy.getElementByTestId('span-hierarchy-table')
          .find('[data-test-subj^="span-hierarchy-row-"]')
          .eq(1)
          .click({ force: true });

        cy.url().should('not.equal', firstUrl);
        cy.url().should('include', 'spanId');
      });

      it('should display span information in right panel', () => {
        // Wait for the main span detail panel and right panel to load
        cy.getElementByTestId('span-detail-panel', { timeout: 15000 }).should('be.visible');

        // Verify the key span information fields are visible
        cy.contains('Service identifier').should('be.visible');
        cy.contains('Span ID').should('be.visible');
        cy.contains('Start time').should('be.visible');
        cy.contains('Span status').should('be.visible');
      });

      it('should show span status information', () => {
        // Wait for the main span detail panel
        cy.getElementByTestId('span-detail-panel', { timeout: 15000 }).should('be.visible');

        // Verify span status is displayed and shows OK, Fault, or Error
        cy.contains('Span status').should('be.visible');

        // Check that status shows one of the expected values
        cy.get('body').then(($body) => {
          const hasOK = $body.find(':contains("OK")').length > 0;
          const hasFault = $body.find(':contains("Fault")').length > 0;
          const hasError = $body.find(':contains("Error")').length > 0;

          expect(hasOK || hasFault || hasError).to.be.true;
        });
      });

      it('should update span tabs when different spans are selected', () => {
        // Wait for the main span detail panel
        cy.getElementByTestId('span-detail-panel', { timeout: 15000 }).should('be.visible');

        // Verify span detail tabs are present
        cy.get('button[role="tab"]').contains('Overview').should('be.visible');
        cy.get('button[role="tab"]').contains('Errors').should('be.visible');
        cy.get('button[role="tab"]').contains('Metadata').should('be.visible');

        // Click different span and verify tabs still work
        cy.getElementByTestId('span-hierarchy-table')
          .find('[data-test-subj^="span-hierarchy-row-"]')
          .eq(1)
          .click({ force: true });

        // Click on Metadata tab
        cy.get('button[role="tab"]').contains('Metadata').click();

        // Wait for tab to be selected and verify it's active - target the button directly
        cy.get('button[role="tab"]:contains("Metadata")').should(
          'have.attr',
          'aria-selected',
          'true'
        );
        cy.get('button[role="tab"]:contains("Metadata")').should('have.class', 'euiTab-isSelected');

        // Switch back to Overview
        cy.get('button[role="tab"]').contains('Overview').click();
        cy.get('button[role="tab"]:contains("Overview")').should(
          'have.attr',
          'aria-selected',
          'true'
        );
      });
    });

    describe('Tab Navigation', () => {
      it('should switch between Timeline and Span list tabs', () => {
        // Verify Timeline tab is active by default
        cy.get('button[role="tab"]:contains("Timeline")').should(
          'have.attr',
          'aria-selected',
          'true'
        );

        // Check if span hierarchy table exists in Timeline view
        cy.getElementByTestId('span-hierarchy-table').should('be.visible');

        // Switch to Span list tab
        cy.get('button[role="tab"]').contains('Span list').click();
        cy.get('button[role="tab"]:contains("Span list")').should(
          'have.attr',
          'aria-selected',
          'true'
        );

        // Verify span hierarchy table is hidden and span list table is shown
        cy.getElementByTestId('span-hierarchy-table').should('not.exist');
        cy.get('.euiDataGrid').should('be.visible');

        // Switch back to Timeline
        cy.get('button[role="tab"]').contains('Timeline').click();
        cy.get('button[role="tab"]:contains("Timeline")').should(
          'have.attr',
          'aria-selected',
          'true'
        );

        // Verify span hierarchy table is visible again in Timeline view
        cy.getElementByTestId('span-hierarchy-table').should('be.visible');
      });

      it('should maintain span selection across tab switches', () => {
        // Wait for the main span detail panel and select a span
        cy.getElementByTestId('span-detail-panel', { timeout: 15000 }).should('be.visible');

        // Store initial URL to compare against
        let initialUrl;
        cy.url().then((url) => {
          initialUrl = url;
        });

        // Click on a different span to change selection
        cy.getElementByTestId('span-hierarchy-table')
          .find('[data-test-subj^="span-hierarchy-row-"]')
          .eq(2)
          .click({ force: true });

        // Wait for URL to update after span selection
        cy.url().should('not.equal', initialUrl);
        cy.url().should('include', 'spanId');

        // Capture selected span ID from URL after it has updated
        let selectedSpanId;
        cy.url().then((url) => {
          const spanIdMatch = url.match(/spanId:'([^']+)'/);
          if (spanIdMatch) {
            selectedSpanId = spanIdMatch[1];
            cy.log(`Selected span ID: ${selectedSpanId}`);
          }
        });

        // Switch to Span list tab
        cy.get('button[role="tab"]').contains('Span list').click();

        // Wait for tab to be active
        cy.get('button[role="tab"]:contains("Span list")').should(
          'have.attr',
          'aria-selected',
          'true'
        );

        // Wait a moment for any URL updates to complete
        cy.wait(500);

        // Verify same span is still selected by checking spanId in URL
        cy.url().should('include', 'spanId');
        cy.url().then((url) => {
          const spanIdMatch = url.match(/spanId:'([^']+)'/);
          if (spanIdMatch && selectedSpanId) {
            cy.log(`Current span ID after tab switch: ${spanIdMatch[1]}`);
            expect(spanIdMatch[1]).to.equal(selectedSpanId);
          }
        });

        // Switch back to Timeline
        cy.get('button[role="tab"]').contains('Timeline').click();

        // Wait for tab to be active
        cy.get('button[role="tab"]:contains("Timeline")').should(
          'have.attr',
          'aria-selected',
          'true'
        );

        // Wait a moment for any URL updates to complete
        cy.wait(500);

        // Verify span selection is maintained by checking spanId in URL
        cy.url().should('include', 'spanId');
        cy.url().then((url) => {
          const spanIdMatch = url.match(/spanId:'([^']+)'/);
          if (spanIdMatch && selectedSpanId) {
            cy.log(`Final span ID after returning to Timeline: ${spanIdMatch[1]}`);
            expect(spanIdMatch[1]).to.equal(selectedSpanId);
          }
        });
      });
    });

    describe('Filter Functionality', () => {
      it('should show status filter and handle error filtering', () => {
        // Status filter button should exist - click to open popover
        cy.getElementByTestId('span-status-filter-button').should('be.visible').click();

        // Click the Error filter option in the popover
        cy.getElementByTestId('status-filter-selectable')
          .find('.euiSelectableList')
          .contains('Error')
          .click();

        // Verify the applied status filter shows as a pill
        cy.getElementByTestId('span-status-filter-chip').should('be.visible');

        // Verify clear filters button appears
        cy.getElementByTestId('clear-all-filters-button').should('be.visible');

        // Clear filters
        cy.getElementByTestId('clear-all-filters-button').click();

        // Verify the status pill disappears
        cy.getElementByTestId('span-status-filter-chip').should('not.exist');
      });
    });

    describe('Performance and Reliability', () => {
      it('should handle page resize without breaking span hierarchy table', () => {
        // Wait for the main span detail panel
        cy.getElementByTestId('span-detail-panel', { timeout: 15000 }).should('be.visible');

        // Resize viewport
        cy.viewport(1200, 800);

        // Wait a moment for resize to take effect
        cy.wait(1000);

        // Verify span hierarchy table is still functional
        cy.getElementByTestId('span-hierarchy-table').should('be.visible');
        cy.getElementByTestId('custom-data-grid')
          .find('[data-test-subj="dataGridRowCell"]')
          .should('have.length.greaterThan', 0);

        // Verify interactions still work
        cy.getElementByTestId('span-hierarchy-table')
          .find('[data-test-subj^="span-hierarchy-row-"]')
          .first()
          .click({ force: true });
        cy.url().should('include', 'spanId');

        // Reset viewport
        cy.viewport(1280, 720);
      });

      it('should load trace data within reasonable time', () => {
        // Verify page loads quickly
        cy.getElementByTestId('span-detail-panel', { timeout: 15000 }).should('be.visible');

        // Verify span hierarchy table and span data is loaded
        cy.getElementByTestId('span-hierarchy-table', { timeout: 15000 }).should('be.visible');
        cy.getElementByTestId('custom-data-grid')
          .find('[data-test-subj="dataGridRowCell"]')
          .should('have.length.greaterThan', 0);

        // Verify right panel has span data
        cy.contains('Service identifier').should('be.visible');
        cy.contains('Span ID').should('be.visible');
      });
    });

    describe('Logs Integration', () => {
      it('should display and interact with Logs tab', () => {
        // Verify all expected tabs are present
        cy.get('button[role="tab"]').contains('Timeline').should('be.visible');
        cy.get('button[role="tab"]').contains('Span list').should('be.visible');

        // Wait for Related logs tab to appear (PPL request needs time to load)
        cy.get('button[role="tab"]', { timeout: 10000 }).should('contain', 'Related logs');

        // Verify Related logs tab shows up with badge count
        cy.get('button[role="tab"]:contains("Related logs")')
          .should('be.visible')
          .within(() => {
            // Check for badge with count (should show number of related logs)
            cy.get('.euiBadge').should('be.visible');
            cy.get('.euiBadge__text').should('exist');
          });

        // Click on Related logs tab
        cy.get('button[role="tab"]:contains("Related logs")').click();

        // Wait for tab to be active
        cy.get('button[role="tab"]:contains("Related logs")').should(
          'have.attr',
          'aria-selected',
          'true'
        );

        // Verify exactly 5 related logs are displayed
        cy.get('[data-test-subj="dataset-logs-table"]', { timeout: 10000 })
          .should('be.visible')
          .within(() => {
            // Count the table rows (excluding header)
            cy.get('tbody tr').should('have.length', 5);
          });

        // Verify logs table contains log data (the trace ID correlation happens behind the scenes)
        cy.get('[data-test-subj="dataset-logs-table"]').should('be.visible');

        // Test "View in Explore" functionality - should always be available with 5 logs
        cy.get('button:contains("View in Discover Logs")').should('be.visible');
      });
    });
  });
};

prepareTestSuite('Traces', traceTestSuite);
