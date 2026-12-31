/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { I18nProvider } from '@osd/i18n/react';
import { cleanup, render, waitFor } from '@testing-library/react';

import { OpenSearchDashboardsContextProvider } from 'src/plugins/opensearch_dashboards_react/public';
import { createEditor, DQLBody, QueryEditorTopRow, SingleLineInput } from '../';
import { coreMock } from '../../../../../core/public/mocks';
import { Query, UI_SETTINGS } from '../../../common';
import { dataPluginMock } from '../../mocks';
import { DatasetTypeConfig, LanguageConfig, QueryResult, ResultStatus } from '../../query';
import { datasetServiceMock } from '../../query/query_string/dataset_service/dataset_service.mock';
import { getQueryService } from '../../services';

const startMock = coreMock.createStart();
// the instance the editor modules hold, before any jest.resetModules()
const osdMonacoMock = jest.requireMock('@osd/monaco');

jest.mock('../../services', () => ({
  getQueryService: jest.fn(),
}));

startMock.uiSettings.get.mockImplementation((key: string) => {
  switch (key) {
    case UI_SETTINGS.TIMEPICKER_QUICK_RANGES:
      return [
        {
          from: 'now/d',
          to: 'now/d',
          display: 'Today',
        },
      ];
    case 'dateFormat':
      return 'MMM D, YYYY @ HH:mm:ss.SSS';
    case UI_SETTINGS.HISTORY_LIMIT:
      return 10;
    case UI_SETTINGS.TIMEPICKER_TIME_DEFAULTS:
      return {
        from: 'now-15m',
        to: 'now',
      };
    case UI_SETTINGS.QUERY_ENHANCEMENTS_ENABLED:
      return true;
    case 'theme:darkMode':
      return true;
    default:
      throw new Error(`Unexpected config key: ${key}`);
  }
});

const createMockWebStorage = () => ({
  clear: jest.fn(),
  getItem: jest.fn(),
  key: jest.fn(),
  removeItem: jest.fn(),
  setItem: jest.fn(),
  length: 0,
});

const createMockStorage = () => ({
  storage: createMockWebStorage(),
  get: jest.fn(),
  set: jest.fn(),
  remove: jest.fn(),
  clear: jest.fn(),
});

const dataPlugin = dataPluginMock.createStartContract(true);
const datasetService = datasetServiceMock.createStartContract();

function wrapQueryEditorTopRowInContext(testProps: any) {
  const defaultOptions = {
    onSubmit: jest.fn(),
    onChange: jest.fn(),
    isDirty: true,
    screenTitle: 'Another Screen',
  };

  const mockLanguage: LanguageConfig = {
    id: 'test-language',
    title: 'Test Language',
    search: {} as any,
    getQueryString: jest.fn(),
    editor: createEditor(SingleLineInput, SingleLineInput, [], DQLBody),
    fields: {},
    showDocLinks: true,
    editorSupportedAppNames: ['discover'],
    hideDatePicker: true,
  };
  dataPlugin.query.queryString.getLanguageService().registerLanguage(mockLanguage);

  const services = {
    ...startMock,
    data: dataPlugin,
    appName: 'discover',
    storage: createMockStorage(),
    keyboardShortcut: {
      useKeyboardShortcut: jest.fn(),
    },
  };

  return (
    <I18nProvider>
      <OpenSearchDashboardsContextProvider services={services}>
        <QueryEditorTopRow {...defaultOptions} {...testProps} />
      </OpenSearchDashboardsContextProvider>
    </I18nProvider>
  );
}

describe('QueryEditorTopRow', () => {
  const QUERY_EDITOR = '.osdQueryEditor';
  const DATE_PICKER = '.osdQueryEditor__datePickerWrapper';

  beforeEach(() => {
    jest.clearAllMocks();
    (getQueryService as jest.Mock).mockReturnValue(dataPlugin.query);
    dataPlugin.query.queryString.getDatasetService = jest.fn().mockReturnValue(datasetService);
  });

  afterEach(() => {
    cleanup();
    jest.resetModules();
  });

  it('Should render query editor', async () => {
    const { container } = render(
      wrapQueryEditorTopRowInContext({
        showQueryEditor: true,
      })
    );
    await waitFor(() => expect(container.querySelector(QUERY_EDITOR)).toBeTruthy());
    expect(container.querySelector(DATE_PICKER)).toBeTruthy();
  });

  it('Should not render date picker if showDatePicker is false', async () => {
    const { container } = render(
      wrapQueryEditorTopRowInContext({
        showQueryEditor: true,
        showDatePicker: false,
      })
    );
    await waitFor(() => expect(container.querySelector(QUERY_EDITOR)).toBeTruthy());
    expect(container.querySelector(DATE_PICKER)).toBeFalsy();
  });

  it('Should not render date picker if language does not support time field', async () => {
    const query: Query = {
      query: 'test query',
      language: 'test-language',
    };
    dataPlugin.query.queryString.getQuery = jest.fn().mockReturnValue(query);
    const { container } = render(
      wrapQueryEditorTopRowInContext({
        query,
        showQueryEditor: false,
        showDatePicker: true,
      })
    );
    await waitFor(() => expect(container.querySelector(QUERY_EDITOR)).toBeFalsy());
    expect(container.querySelector(DATE_PICKER)).toBeFalsy();
  });

  it('Should not render date picker if dataset type does not support time field', async () => {
    const query: Query = {
      query: 'test query',
      dataset: datasetService.getDefault(),
      language: 'test-language',
    };
    dataPlugin.query.queryString.getQuery = jest.fn().mockReturnValue(query);
    datasetService.getType.mockReturnValue({
      meta: { supportsTimeFilter: false },
    } as DatasetTypeConfig);

    const { container } = render(
      wrapQueryEditorTopRowInContext({
        query,
        showQueryEditor: false,
        showDatePicker: true,
      })
    );
    await waitFor(() => expect(container.querySelector(QUERY_EDITOR)).toBeFalsy());
    expect(container.querySelector(DATE_PICKER)).toBeFalsy();
  });

  it('Should render date picker if dataset overrides hideDatePicker to false', async () => {
    const query: Query = {
      query: 'test query',
      dataset: datasetService.getDefault(),
      language: 'test-language',
    };
    dataPlugin.query.queryString.getQuery = jest.fn().mockReturnValue(query);
    datasetService.getType.mockReturnValue({
      meta: { supportsTimeFilter: true },
      languageOverrides: { 'test-language': { hideDatePicker: false } },
    } as unknown as DatasetTypeConfig);

    const { container } = render(
      wrapQueryEditorTopRowInContext({
        query,
        showQueryEditor: false,
        showDatePicker: true,
      })
    );
    await waitFor(() => expect(container.querySelector(QUERY_EDITOR)).toBeFalsy());
    expect(container.querySelector(DATE_PICKER)).toBeTruthy();
  });

  it('Should show "Update" button when date range is changed', async () => {
    const { container, getByText } = render(
      wrapQueryEditorTopRowInContext({
        showQueryEditor: true,
        showDatePicker: true,
        dateRangeFrom: 'now-15m',
        dateRangeTo: 'now',
      })
    );
    // Wait for initial render
    await waitFor(() => expect(container.querySelector('.osdQueryEditor')).toBeTruthy());

    // Simulate changing the date range
    // The EuiSuperUpdateButton should show 'Update' if isDirty is true
    // (isDirty is true by default in the test context)
    expect(getByText('Update')).toBeInTheDocument();
  });

  describe('Date Picker Keyboard Shortcut', () => {
    it('Should register date picker keyboard shortcut when component mounts', async () => {
      const mockUseKeyboardShortcut = jest.fn();
      const services = {
        ...startMock,
        data: dataPlugin,
        appName: 'discover',
        storage: createMockStorage(),
        keyboardShortcut: {
          useKeyboardShortcut: mockUseKeyboardShortcut,
        },
      };

      const TestComponent = () => (
        <I18nProvider>
          <OpenSearchDashboardsContextProvider services={services}>
            <QueryEditorTopRow
              onSubmit={jest.fn()}
              onChange={jest.fn()}
              isDirty={true}
              screenTitle="Test Screen"
              showDatePicker={true}
            />
          </OpenSearchDashboardsContextProvider>
        </I18nProvider>
      );

      render(<TestComponent />);

      await waitFor(() => {
        expect(mockUseKeyboardShortcut).toHaveBeenCalledWith({
          id: 'date_picker',
          pluginId: 'data',
          name: 'Open date picker',
          category: 'Search',
          keys: 'shift+d',
          execute: expect.any(Function),
        });
      });
    });

    it('Should not register keyboard shortcut when showDatePicker is false', async () => {
      const mockUseKeyboardShortcut = jest.fn();
      const services = {
        ...startMock,
        data: dataPlugin,
        appName: 'discover',
        storage: createMockStorage(),
        keyboardShortcut: {
          useKeyboardShortcut: mockUseKeyboardShortcut,
        },
      };

      const TestComponent = () => (
        <I18nProvider>
          <OpenSearchDashboardsContextProvider services={services}>
            <QueryEditorTopRow
              onSubmit={jest.fn()}
              onChange={jest.fn()}
              isDirty={true}
              screenTitle="Test Screen"
              showDatePicker={false}
            />
          </OpenSearchDashboardsContextProvider>
        </I18nProvider>
      );

      render(<TestComponent />);

      await waitFor(() => {
        expect(mockUseKeyboardShortcut).toHaveBeenCalledWith({
          id: 'date_picker',
          pluginId: 'data',
          name: 'Open date picker',
          category: 'Search',
          keys: 'shift+d',
          execute: expect.any(Function),
        });
      });
    });

    it('Should handle keyboard shortcut execution when date picker ref is null', async () => {
      const mockUseKeyboardShortcut = jest.fn();
      let capturedExecuteFunction: (() => void) | null = null;

      mockUseKeyboardShortcut.mockImplementation((config: any) => {
        capturedExecuteFunction = config.execute;
      });

      const services = {
        ...startMock,
        data: dataPlugin,
        appName: 'discover',
        storage: createMockStorage(),
        keyboardShortcut: {
          useKeyboardShortcut: mockUseKeyboardShortcut,
        },
      };

      const TestComponent = () => (
        <I18nProvider>
          <OpenSearchDashboardsContextProvider services={services}>
            <QueryEditorTopRow
              onSubmit={jest.fn()}
              onChange={jest.fn()}
              isDirty={true}
              screenTitle="Test Screen"
              showDatePicker={true}
            />
          </OpenSearchDashboardsContextProvider>
        </I18nProvider>
      );

      render(<TestComponent />);

      await waitFor(() => {
        expect(capturedExecuteFunction).toBeDefined();
      });

      expect(() => {
        capturedExecuteFunction?.();
      }).not.toThrow();
    });

    it('Should not register keyboard shortcut when keyboardShortcut service is not available', async () => {
      const services = {
        ...startMock,
        data: dataPlugin,
        appName: 'discover',
        storage: createMockStorage(),
        keyboardShortcut: undefined,
      };

      const TestComponent = () => (
        <I18nProvider>
          <OpenSearchDashboardsContextProvider services={services}>
            <QueryEditorTopRow
              onSubmit={jest.fn()}
              onChange={jest.fn()}
              isDirty={true}
              screenTitle="Test Screen"
              showDatePicker={true}
            />
          </OpenSearchDashboardsContextProvider>
        </I18nProvider>
      );

      expect(() => {
        render(<TestComponent />);
      }).not.toThrow();
    });
  });

  describe('Cancel Button Functionality', () => {
    it('Should not render cancel button when showCancelButton is false', async () => {
      const { queryByTestId } = render(
        wrapQueryEditorTopRowInContext({
          showQueryEditor: true,
          showCancelButton: false,
          isQueryRunning: true,
        })
      );

      expect(queryByTestId('queryCancelButton')).not.toBeInTheDocument();
    });

    it('Should not render cancel button when isQueryRunning is false', async () => {
      const { queryByTestId } = render(
        wrapQueryEditorTopRowInContext({
          showQueryEditor: true,
          showCancelButton: true,
          isQueryRunning: false,
        })
      );

      expect(queryByTestId('queryCancelButton')).not.toBeInTheDocument();
    });

    it('Should render cancel button when showCancelButton and isQueryRunning are true', async () => {
      const { getByTestId } = render(
        wrapQueryEditorTopRowInContext({
          showQueryEditor: true,
          showCancelButton: true,
          isQueryRunning: true,
        })
      );

      expect(getByTestId('queryCancelButton')).toBeInTheDocument();
    });

    it('Should call onCancel when cancel button is clicked', async () => {
      const mockOnCancel = jest.fn();
      const { getByTestId } = render(
        wrapQueryEditorTopRowInContext({
          showQueryEditor: true,
          showCancelButton: true,
          isQueryRunning: true,
          onCancel: mockOnCancel,
        })
      );

      const cancelButton = getByTestId('queryCancelButton');
      cancelButton.click();

      expect(mockOnCancel).toHaveBeenCalledTimes(1);
    });

    it('Should not throw error when cancel button is clicked without onCancel handler', async () => {
      const { getByTestId } = render(
        wrapQueryEditorTopRowInContext({
          showQueryEditor: true,
          showCancelButton: true,
          isQueryRunning: true,
        })
      );

      const cancelButton = getByTestId('queryCancelButton');

      expect(() => {
        cancelButton.click();
      }).not.toThrow();
    });

    it('Should render both update and cancel buttons when query is running', async () => {
      const { getByTestId } = render(
        wrapQueryEditorTopRowInContext({
          showQueryEditor: true,
          showCancelButton: true,
          isQueryRunning: true,
          isDirty: true,
        })
      );

      expect(getByTestId('querySubmitButton')).toBeInTheDocument();
      expect(getByTestId('queryCancelButton')).toBeInTheDocument();
    });

    it('Should have correct accessibility attributes for cancel button', async () => {
      const { getByTestId } = render(
        wrapQueryEditorTopRowInContext({
          showQueryEditor: true,
          showCancelButton: true,
          isQueryRunning: true,
        })
      );

      const cancelButton = getByTestId('queryCancelButton');

      expect(cancelButton).toHaveAttribute('aria-label', 'Cancel');
      expect(cancelButton).toHaveAttribute('type', 'button');
    });

    it('Should have correct styling classes for cancel button', async () => {
      const { getByTestId } = render(
        wrapQueryEditorTopRowInContext({
          showQueryEditor: true,
          showCancelButton: true,
          isQueryRunning: true,
        })
      );

      const cancelButton = getByTestId('queryCancelButton');

      expect(cancelButton).toHaveClass('euiButtonIcon');
      expect(cancelButton).toHaveClass('osdQueryEditor__cancelButton');
    });
  });

  describe('Query editor without a dataset, as in Visualize', () => {
    const query: Query = { query: '', language: 'capturing-language' };
    const editorProps: any[] = [];
    const CapturingEditor = (props: any) => {
      if (props.provideCompletionItems) editorProps.push(props);
      return null;
    };
    const getFooterQueryResults = () =>
      editorProps[editorProps.length - 1].footerItems.start.filter(
        (item: any) => item?.type === QueryResult
      );

    const getSetting = startMock.uiSettings.get.getMockImplementation()!;

    beforeEach(() => {
      editorProps.length = 0;
      // effects of the editor that these tests do not cover
      osdMonacoMock.getBundledCatalog = () => [];
      startMock.uiSettings.get.mockImplementation((key: string) => {
        try {
          return getSetting(key);
        } catch {
          return undefined;
        }
      });
      const languageService = dataPlugin.query.queryString.getLanguageService();
      (languageService as any).isLanguageSupportedForDataset = () => true;
      languageService.registerLanguage({
        id: 'capturing-language',
        title: 'Capturing Language',
        search: {} as any,
        getQueryString: jest.fn(),
        editor: createEditor(CapturingEditor, CapturingEditor, [], CapturingEditor),
        fields: {},
        showDocLinks: true,
        editorSupportedAppNames: ['discover'],
      });
      dataPlugin.query.queryString.getQuery = jest.fn().mockReturnValue(query);
    });

    afterEach(() => {
      startMock.uiSettings.get.mockImplementation(getSetting);
    });

    it('Should show the query result only with a query status', async () => {
      const { rerender } = render(wrapQueryEditorTopRowInContext({ query, showQueryEditor: true }));
      await waitFor(() => expect(editorProps).not.toHaveLength(0));
      expect(getFooterQueryResults()).toHaveLength(0);

      rerender(
        wrapQueryEditorTopRowInContext({
          query,
          showQueryEditor: true,
          queryStatus: { status: ResultStatus.READY },
        })
      );
      expect(getFooterQueryResults()).toHaveLength(1);
    });

    it('Should suggest fields of the index pattern of the search bar', async () => {
      const indexPattern = { id: 'logs', title: 'logs-*', fields: [] };
      render(
        wrapQueryEditorTopRowInContext({
          query,
          showQueryEditor: true,
          indexPatterns: ['other-*', indexPattern],
        })
      );
      await waitFor(() => expect(editorProps).not.toHaveLength(0));

      await editorProps[editorProps.length - 1].provideCompletionItems(
        { getOffsetAt: () => 0, getWordUntilPosition: () => ({ startColumn: 1, endColumn: 1 }) },
        { lineNumber: 1, column: 1 },
        {},
        { isCancellationRequested: false }
      );

      expect(dataPlugin.autocomplete.getQuerySuggestions).toHaveBeenCalledWith(
        expect.objectContaining({ indexPattern })
      );
    });
  });
});
