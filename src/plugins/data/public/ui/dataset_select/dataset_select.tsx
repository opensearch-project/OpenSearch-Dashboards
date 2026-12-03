/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { isEqual } from 'lodash';
import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
  EuiButton,
  EuiButtonEmpty,
  EuiContextMenu,
  EuiDescriptionList,
  EuiFlexGroup,
  EuiFlexItem,
  EuiIcon,
  EuiPopover,
  EuiPopoverFooter,
  EuiSelectable,
  EuiSelectableOption,
  EuiToolTip,
  EuiBadge,
  EuiHighlight,
  EuiText,
  EuiPopoverTitle,
  EuiSplitPanel,
  EuiModal,
  EuiModalHeader,
  EuiModalHeaderTitle,
  EuiModalBody,
  EuiBasicTable,
  EuiFieldSearch,
  EuiSpacer,
  EuiCallOut,
  EuiLink,
  PopoverAnchorPosition,
} from '@elastic/eui';
import { i18n } from '@osd/i18n';
import { FormattedMessage } from '@osd/i18n/react';
import {
  useOpenSearchDashboards,
  toMountPoint,
} from '../../../../opensearch_dashboards_react/public';
import { CORE_SIGNAL_TYPES, Dataset, DEFAULT_DATA, DataStructure, Query } from '../../../common';
import { IDataPluginServices } from '../../types';
import { DatasetDetails } from './dataset_details';
import { AdvancedSelector } from '../dataset_selector/advanced_selector';
import './_index.scss';

interface TimeBasedDatasetDisclaimerProps {
  onClick: () => void;
}

const TimeBasedDatasetDisclaimer: React.FC<TimeBasedDatasetDisclaimerProps> = ({ onClick }) => (
  <EuiCallOut
    color="primary"
    size="s"
    className="datasetSelect__timeBasedDisclaimer"
    data-test-subj="TimeBasedDatasetCallout"
  >
    <EuiText size="xs">
      <EuiIcon type="iInCircle" size="s" />{' '}
      <FormattedMessage
        id="data.datasetSelect.timeBasedDatasetDisclaimer.message"
        defaultMessage="Only time-based Datasets are supported."
      />{' '}
      <EuiLink onClick={onClick} data-test-subj="TimeBasedDatasetCalloutDatasetNavigationButton">
        <FormattedMessage
          id="data.datasetSelect.timeBasedDatasetDisclaimer.createLink"
          defaultMessage="Create a time-based Dataset here."
        />
      </EuiLink>
    </EuiText>
  </EuiCallOut>
);

export interface DetailedDataset extends Dataset {
  description?: string;
  displayName?: string;
  signalType?: string;
}

export interface DatasetSelectProps {
  onSelect: (dataset: Dataset | undefined) => void;
  supportedTypes?: string[];
  // signalType can support string, null and string[]
  // if it is an array, it will fetch all the mentioned signal type
  // in such case created dataset should not have signal type labeled
  signalType: string | null | string[];
  showNonTimeFieldDatasets?: boolean;
  appName?: string;
  /**
   * When provided, the component operates in "controlled" mode:
   * - The selected dataset is determined by this prop instead of `queryString.getQuery().dataset`
   * - This avoids calling `queryString.setQuery()` which would trigger global searches
   * - Useful when embedding DatasetSelect in contexts like Dashboard variable editors
   *   where modifying the global query state is undesirable
   */
  controlledSelectedDataset?: DetailedDataset;
  /**
   * Force controlled mode. Defaults to inferring it from
   * `controlledSelectedDataset !== undefined`, which lets a controlled consumer
   * fall back to the global `queryString` dataset when its selection is undefined.
   * Pass this to stay controlled regardless of the current selection.
   */
  isControlled?: boolean;
  /**
   * Select the default dataset on the first load when none is selected. Defaults to true; pass
   * false when an empty selection is meaningful
   */
  autoSelectDefault?: boolean;
  /**
   * Where the popover opens relative to the button. Defaults to `downLeft`; pass `upLeft` when
   * the selector sits low on the page (e.g. the in-context editor's query panel).
   */
  anchorPosition?: PopoverAnchorPosition;
}

interface ViewDatasetsModalProps {
  datasets: DetailedDataset[];
  isLoading: boolean;
  onClose: () => void;
  services: IDataPluginServices;
}

const checkDatasetCompatibleWithSignalType = (
  dataset: DetailedDataset,
  signalType: string
): boolean => {
  if (signalType === CORE_SIGNAL_TYPES.TRACES) {
    return dataset.signalType === CORE_SIGNAL_TYPES.TRACES;
  } else if (signalType === CORE_SIGNAL_TYPES.LOGS) {
    return dataset.signalType === CORE_SIGNAL_TYPES.LOGS || !dataset.signalType;
  } else if (signalType === CORE_SIGNAL_TYPES.METRICS) {
    return dataset.signalType === CORE_SIGNAL_TYPES.METRICS || !dataset.signalType;
  }
  return true;
};

const isDatasetCompatibleWithSignalType = (
  dataset: DetailedDataset,
  signalType: string | null | string[]
): boolean => {
  if (!signalType) return true;

  if (Array.isArray(signalType)) {
    const result = signalType.some((type) => checkDatasetCompatibleWithSignalType(dataset, type));
    return result;
  }
  return checkDatasetCompatibleWithSignalType(dataset, signalType);
};

const ViewDatasetsModal: React.FC<ViewDatasetsModalProps> = ({
  datasets,
  isLoading,
  onClose,
  services,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const { data, application } = services;
  const { queryString } = data.query;
  const datasetService = queryString.getDatasetService();

  const filteredDatasets = useMemo(() => {
    if (!searchQuery) return datasets;
    const lowerSearch = searchQuery.toLowerCase();
    return datasets.filter((dataset) => {
      const displayName = (dataset.displayName || dataset.title).toLowerCase();
      const description = dataset.description?.toLowerCase() || '';
      const signalType = dataset.signalType?.toLowerCase() || '';
      const dataSourceName = dataset.dataSource?.title?.toLowerCase() || 'local cluster';
      const indexPattern = dataset.title.toLowerCase();

      return (
        displayName.includes(lowerSearch) ||
        description.includes(lowerSearch) ||
        signalType.includes(lowerSearch) ||
        dataSourceName.includes(lowerSearch) ||
        indexPattern.includes(lowerSearch)
      );
    });
  }, [datasets, searchQuery]);

  const handleDatasetClick = useCallback(
    (dataset: DetailedDataset) => {
      onClose();
      // @ts-expect-error TS18048 TODO(ts-error): fixme
      application.navigateToApp('datasets', {
        path: `/patterns/${dataset.id}`,
      });
    },
    [onClose, application]
  );

  const columns = [
    {
      field: 'displayName',
      name: i18n.translate('data.datasetSelect.viewModal.nameColumn', {
        defaultMessage: 'Dataset',
      }),
      render: (displayName: string, dataset: DetailedDataset) => {
        const typeConfig = datasetService.getType(dataset.type);
        const iconType = typeConfig?.meta?.icon?.type || 'database';
        return (
          <EuiFlexGroup gutterSize="s" alignItems="center" responsive={false}>
            <EuiFlexItem grow={false}>
              <EuiIcon type={iconType} size="m" />
            </EuiFlexItem>
            <EuiFlexItem>
              <EuiText size="s">
                <strong>{displayName || dataset.title}</strong>
              </EuiText>
            </EuiFlexItem>
          </EuiFlexGroup>
        );
      },
      sortable: true,
    },
    {
      field: 'signalType',
      name: i18n.translate('data.datasetSelect.viewModal.typeColumn', {
        defaultMessage: 'Type',
      }),
      render: (signalType: string | undefined) => {
        if (!signalType) {
          return '—';
        }
        // Capitalize first letter for display
        return signalType.charAt(0).toUpperCase() + signalType.slice(1).toLowerCase();
      },
      sortable: true,
    },
    {
      field: 'title',
      name: i18n.translate('data.datasetSelect.viewModal.dataColumn', {
        defaultMessage: 'Datasource',
      }),
      render: (title: string, dataset: DetailedDataset) => {
        const dataSourceName = dataset.dataSource?.title || 'Local cluster';
        return (
          <div>
            <EuiFlexGroup gutterSize="xs" alignItems="center" responsive={false}>
              <EuiFlexItem grow={false}>
                <EuiIcon type="database" size="s" />
              </EuiFlexItem>
              <EuiFlexItem grow={false}>
                <EuiText size="s">{dataSourceName}</EuiText>
              </EuiFlexItem>
            </EuiFlexGroup>
            <EuiText size="s" color="subdued">
              {title}
            </EuiText>
          </div>
        );
      },
      sortable: true,
    },
    {
      field: 'description',
      name: i18n.translate('data.datasetSelect.viewModal.descriptionColumn', {
        defaultMessage: 'Description',
      }),
      render: (description: string) => description || '—',
      truncateText: true,
    },
  ];

  return (
    <EuiModal onClose={onClose} maxWidth="800px">
      <EuiModalHeader>
        <EuiModalHeaderTitle>
          <FormattedMessage
            id="data.datasetSelect.viewModal.title"
            defaultMessage="Workspace datasets"
          />
        </EuiModalHeaderTitle>
      </EuiModalHeader>
      <EuiModalBody>
        <TimeBasedDatasetDisclaimer
          onClick={() => {
            onClose();
            services.application?.navigateToApp('datasets');
          }}
        />
        <EuiFieldSearch
          placeholder={i18n.translate('data.datasetSelect.viewModal.searchPlaceholder', {
            defaultMessage: 'Search...',
          })}
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          isClearable
          fullWidth
        />
        <EuiSpacer size="s" />
        <EuiBasicTable
          items={filteredDatasets}
          columns={columns}
          loading={isLoading}
          rowProps={(dataset) => ({
            onClick: () => handleDatasetClick(dataset),
            style: { cursor: 'pointer' },
          })}
          // @ts-expect-error TS2739 TODO(ts-error): fixme
          pagination={{
            pageSize: 10,
            pageSizeOptions: [10],
          }}
        />
      </EuiModalBody>
    </EuiModal>
  );
};

/**
 * @experimental This component is experimental and may change in future versions
 */
const DatasetSelect: React.FC<DatasetSelectProps> = ({
  onSelect,
  supportedTypes,
  signalType,
  showNonTimeFieldDatasets = true,
  controlledSelectedDataset,
  isControlled: isControlledProp,
  autoSelectDefault = true,
  anchorPosition = 'downLeft',
}) => {
  const isControlled = isControlledProp ?? controlledSelectedDataset !== undefined;
  const { services } = useOpenSearchDashboards<IDataPluginServices>();
  const isMounted = useRef(true);
  const hasCompletedInitialLoad = useRef(false);
  const previousSignalType = useRef(signalType);
  const controlledSelectedDatasetRef = useRef(controlledSelectedDataset);
  controlledSelectedDatasetRef.current = controlledSelectedDataset;
  const [isOpen, setIsOpen] = useState(false);
  const [datasets, setDatasets] = useState<DetailedDataset[]>([]);
  const [selectedDataset, setSelectedDataset] = useState<DetailedDataset | undefined>();
  const [defaultDatasetId, setDefaultDatasetId] = useState<string | undefined>();
  const [isLoading, setIsLoading] = useState(true);
  const { data, overlays } = services;
  const {
    dataViews,
    query: { queryString },
  } = data;
  const datasetService = queryString.getDatasetService();

  const currentQuery = queryString.getQuery();
  const currentDataset = currentQuery.dataset;

  // Handle signal type changes (e.g., navigating from logs to traces)
  const normalize = (value: string | string[] | null) =>
    Array.isArray(value) ? [...new Set(value)].sort() : value;

  useEffect(() => {
    const signalTypeChanged = !isEqual(
      normalize(previousSignalType.current),
      normalize(signalType)
    );
    if (signalTypeChanged) {
      previousSignalType.current = signalType;
      // Reset initial load flag AND clear datasets to force refetch with new signal type
      hasCompletedInitialLoad.current = false;
      setDatasets([]);
    }
  }, [signalType]);

  // Controlled mode: sync selectedDataset from prop
  useEffect(() => {
    if (isControlled) {
      setSelectedDataset(controlledSelectedDataset);
    }
  }, [isControlled, controlledSelectedDataset]);

  // Uncontrolled mode: sync selectedDataset from queryString
  useEffect(() => {
    if (isControlled) return; // Skip in controlled mode

    const updateSelectedDataset = async () => {
      if (!currentDataset) {
        setSelectedDataset(undefined);
        return;
      }

      // If datasets array is empty during a refetch, don't update selection
      // This prevents clearing the dataset when fetchDatasets temporarily clears the array.
      // Once the refetch has finished an empty list is final, so fall through to the fallback
      // (otherwise a dataset that is not in the list, e.g. from the URL, shows "Select dataset").
      if (datasets.length === 0 && hasCompletedInitialLoad.current && isLoading) {
        return;
      }

      const matchingDataset = datasets.find((d) => d.id === currentDataset.id);
      if (matchingDataset) {
        const isCompatible = isDatasetCompatibleWithSignalType(matchingDataset, signalType);

        if (isCompatible) {
          setSelectedDataset(matchingDataset);
        } else {
          // Don't clear incompatible dataset - just ignore it
          // This handles cases where flyouts temporarily change the query dataset
          // Keep the current UI state - don't update
        }
        return;
      }

      // FALLBACK: Dataset not in list (e.g., from URL, saved query, or non-index-pattern type)
      // Only fetch if initial load is complete to avoid race with fetchDatasets()
      if (!hasCompletedInitialLoad.current) {
        return;
      }

      // For non-index-pattern datasets (e.g., PROMETHEUS), try to enrich with DataView details
      // Use onlyCheckCache=true for non-index-pattern types since they may not have DataViews
      const onlyCheckCache = currentDataset.type !== DEFAULT_DATA.SET_TYPES.INDEX_PATTERN;
      const dataView = await dataViews.get(currentDataset.id, onlyCheckCache);

      // If dataView is not in cache (onlyCheckCache returns undefined), use currentDataset as-is
      if (!dataView) {
        setSelectedDataset(currentDataset as DetailedDataset);
        return;
      }

      // Enrich the dataset with DataView details
      const detailedDataset = {
        ...currentDataset,
        description: dataView.description,
        displayName: dataView.displayName,
        signalType: dataView.signalType,
      } as DetailedDataset;

      const isCompatible = isDatasetCompatibleWithSignalType(detailedDataset, signalType);

      if (isCompatible) {
        setSelectedDataset(detailedDataset);
      }
    };
    updateSelectedDataset();
  }, [
    isControlled,
    currentDataset,
    dataViews,
    datasets,
    isLoading,
    signalType,
    queryString,
    currentQuery.language,
    onSelect,
  ]);

  const datasetTypeConfig = datasetService.getType(
    selectedDataset?.sourceDatasetRef?.type || selectedDataset?.type || ''
  );
  const datasetIcon = datasetTypeConfig?.meta?.icon?.type || 'database';

  const fetchDatasets = useCallback(async () => {
    if (!isMounted.current) return;

    setIsLoading(true);
    setDatasets([]);

    try {
      const fetchedDatasets: DetailedDataset[] = [];

      // Index patterns: fetch lightweight metadata (title, time field, data source, signal type,
      // description, type) through the type config instead of materializing a full DataView per
      // pattern. The heavy field list is not needed to render the list and is fetched lazily when a
      // dataset is actually selected, so this scales to workspaces with many index patterns.
      // `schemaMappings` is intentionally not carried here — the list/tooltip don't use it, and the
      // consumers that do (e.g. trace-log correlation) re-resolve the dataset by id themselves.
      const indexPatternType = datasetService.getType(DEFAULT_DATA.SET_TYPES.INDEX_PATTERN);
      if (indexPatternType?.fetch) {
        try {
          const indexPatternRoot: DataStructure = {
            id: indexPatternType.id,
            title: indexPatternType.title,
            type: DEFAULT_DATA.SET_TYPES.INDEX_PATTERN,
          };
          // Skip query-editor meta enrichment: the list only needs core dataset metadata, and
          // that enrichment can block on per-data-source language lookups.
          const result = await indexPatternType.fetch(services, [indexPatternRoot], {
            skipQueryEditorMeta: true,
          });
          // toDataset populates displayName/signalType/description/type from the pattern's meta.
          result.children?.forEach((child) => {
            fetchedDatasets.push(
              indexPatternType.toDataset([indexPatternRoot, child]) as DetailedDataset
            );
          });
        } catch (error) {
          // Don't let an index-pattern fetch failure wipe out the other dataset types below.
          // eslint-disable-next-line no-console
          console.error('[DatasetSelect] Error fetching index patterns:', error);
        }
      }

      // Other dataset types that do not use data views (e.g., PROMETHEUS) have their own fetch
      // mechanism via the type config.
      await Promise.all(
        supportedTypes?.map(async (type) => {
          if ([DEFAULT_DATA.SET_TYPES.INDEX_PATTERN, DEFAULT_DATA.SET_TYPES.INDEX].includes(type))
            return;
          const typeConfig = datasetService.getType(type);
          if (!typeConfig?.fetch) return;
          const datasetRoot: DataStructure = { id: typeConfig.id, title: typeConfig.title, type };
          try {
            const result = await typeConfig.fetch(services, [datasetRoot]);
            // Children that need further navigation (e.g. containers whose datasets are one
            // level down) are not datasets themselves; those types are only selectable through
            // the advanced selector.
            if (result.hasNext) return;
            result.children?.forEach((child) => {
              const dataset = typeConfig.toDataset([datasetRoot, child]);
              fetchedDatasets.push({
                ...dataset,
                displayName: child.title,
              });
            });
          } catch (error) {
            // Like the index patterns above: one failing type must not hide the others.
            // eslint-disable-next-line no-console
            console.error(`[DatasetSelect] Error fetching datasets of type ${type}:`, error);
          }
        }) || []
      );

      const onFilter = (detailedDataset: DetailedDataset) => {
        const types = Array.isArray(signalType) ? signalType : [signalType];

        const signalTypeMatch = types.some((type) => {
          if (type === CORE_SIGNAL_TYPES.TRACES) {
            return detailedDataset.signalType === CORE_SIGNAL_TYPES.TRACES;
          }

          if (type === CORE_SIGNAL_TYPES.METRICS) {
            return detailedDataset.signalType === CORE_SIGNAL_TYPES.METRICS;
          }

          return detailedDataset.signalType !== CORE_SIGNAL_TYPES.TRACES;
        });

        if (!signalTypeMatch) {
          return false;
        }

        // Filter by time field requirement
        if (!showNonTimeFieldDatasets && !detailedDataset.timeFieldName) {
          return false;
        }

        // Filter by supportedAppNames
        const typeConfig = datasetService.getType(detailedDataset.type);
        const appNameMatch =
          !typeConfig?.meta?.supportedAppNames ||
          typeConfig.meta.supportedAppNames.includes(services.appName);

        if (!appNameMatch) return false;

        if (!datasetService.isDatasetAllowed(detailedDataset, services.appName)) return false;

        return true;
      };

      const filteredDatasets = fetchedDatasets.filter(onFilter);

      // Deduplicate datasets by id to prevent duplicates from multiple sources
      const deduplicatedDatasets = Array.from(
        new Map(filteredDatasets.map((dataset) => [dataset.id, dataset])).values()
      );

      // Sort alphabetically by display label, matching the label shown in the selector
      deduplicatedDatasets.sort((a, b) =>
        (a.displayName || a.title).localeCompare(b.displayName || b.title, undefined, {
          sensitivity: 'base',
        })
      );

      // Read the default dataset id from settings rather than building a full DataView just to
      // read its id. A stale id simply means no "Default" badge and the first-available fallback,
      // which is the same behavior the previous getDefault() failure path had.
      const defaultDatasetIdSetting = services.uiSettings?.get('defaultIndex') as
        string | undefined;
      if (defaultDatasetIdSetting) {
        setDefaultDatasetId(defaultDatasetIdSetting);
      }
      const defaultDataset =
        deduplicatedDatasets.find((d) => d.id === defaultDatasetIdSetting) ??
        deduplicatedDatasets[0];
      // Get fresh current dataset value at execution time. In controlled mode the
      // selection lives in the consumer's prop, not in the global query state.
      const currentlySelectedDataset = isControlled
        ? controlledSelectedDatasetRef.current
        : queryString.getQuery().dataset;

      // Only auto-select datasets on initial load when there's no dataset selected
      // During refetches (e.g., when flyouts open), we don't want to trigger dataset changes
      // IMPORTANT: Don't run auto-select when signalType is null (component is still mounting)
      // IMPORTANT: Don't override a dataset that's already selected - it may have been set by
      // a saved query, test, or manual selection, and may not be in the fetched list
      if (
        autoSelectDefault &&
        !hasCompletedInitialLoad.current &&
        signalType !== null &&
        !currentlySelectedDataset &&
        defaultDataset
      ) {
        // No dataset selected but default is available - select it
        onSelect(defaultDataset);
      }
      if (isMounted.current) {
        setDatasets(deduplicatedDatasets);
      }
    } catch (error) {
      // eslint-disable-next-line no-console
      console.error('[DatasetSelect] Error fetching datasets:', error);
    } finally {
      if (isMounted.current) {
        setIsLoading(false);
        hasCompletedInitialLoad.current = true;
      }
    }
  }, [
    signalType,
    onSelect,
    queryString,
    datasetService,
    services,
    supportedTypes,
    showNonTimeFieldDatasets,
    isControlled,
    autoSelectDefault,
  ]);

  useEffect(() => {
    isMounted.current = true;
    fetchDatasets();
    return () => {
      isMounted.current = false;
    };
  }, [fetchDatasets]);

  const togglePopover = useCallback(() => setIsOpen(!isOpen), [isOpen]);
  const closePopover = useCallback(() => {
    setIsOpen(false);
  }, []);

  const options = datasets.map((dataset) => {
    const { id, title, type, description, displayName, dataSource, timeFieldName } = dataset;
    const isSelected = id === selectedDataset?.id;
    const isDefault = id === defaultDatasetId;
    const typeConfig = datasetService.getType(type);
    const iconType = typeConfig?.meta?.icon?.type || 'database';
    const label = displayName || title;

    // Build subtitle with data source and time field
    const subtitleParts = [];
    if (dataSource?.title) {
      subtitleParts.push(dataSource.title);
    } else {
      // For local data sources (no dataSourceRef), show "Local cluster"
      subtitleParts.push(
        i18n.translate('data.datasetSelect.localCluster', {
          defaultMessage: 'Local cluster',
        })
      );
    }
    if (timeFieldName) {
      subtitleParts.push(
        i18n.translate('data.datasetSelect.timeField', {
          defaultMessage: 'Time field: {timeField}',
          values: { timeField: timeFieldName },
        })
      );
    }
    const subtitle = subtitleParts.length > 0 ? subtitleParts.join(' • ') : '';

    // Prepending the label to the searchable label to allow for better search, render will strip it out
    // Adding a separator before subtitle if it exists so renderOption can parse it correctly
    const searchableLabel = subtitle
      ? `${label} ${subtitle}${description && description.trim() !== '' ? ` - ${description}` : ''}`
      : `${label}${description && description.trim() !== '' ? ` - ${description}` : ''}`;

    return {
      label,
      searchableLabel: searchableLabel || title,
      key: id,
      checked: isSelected ? ('on' as const) : undefined,
      prepend: <EuiIcon size="s" type={iconType} />,
      'data-test-subj': `datasetSelectOption-${title}`,
      append: isDefault ? (
        <EuiBadge>
          {i18n.translate('data.datasetSelect.defaultLabel', {
            defaultMessage: 'Default',
          })}
        </EuiBadge>
      ) : undefined,
    };
  });

  const handleOptionChange = useCallback(
    async (newOptions: EuiSelectableOption[]) => {
      const selectedOption = newOptions.find((option) => option.checked === 'on');
      if (selectedOption) {
        const dataset = datasets.find((d) => d.id === selectedOption.key);
        if (dataset) {
          closePopover();
          onSelect(dataset);
        }
      }
    },
    [datasets, closePopover, onSelect]
  );

  const datasetTitle = useMemo(() => {
    if (!selectedDataset) {
      return i18n.translate('data.datasetSelect.selectDataLabel', {
        defaultMessage: 'Select dataset',
      });
    }

    if (selectedDataset.displayName) {
      return selectedDataset.displayName;
    }

    return selectedDataset.title;
  }, [selectedDataset]);

  const metricsFooterContent = (
    <EuiFlexItem grow={false} className="datasetSelect__footerItem">
      <EuiButton
        className="datasetSelect__associateButton"
        data-test-subj="datasetSelectorAssociateDataSourcesButton"
        iconType="popout"
        iconSide="left"
        size="s"
        onClick={() => {
          closePopover();
          window.open(
            `${services.http.basePath.get()}/app/management/opensearch-dashboards/dataSources`,
            '_blank',
            'noopener,noreferrer'
          );
        }}
      >
        <FormattedMessage
          id="data.datasetSelect.manageDataSourcesButton"
          defaultMessage="Manage data sources"
        />
      </EuiButton>
    </EuiFlexItem>
  );

  const defaultFooterContent = (
    <>
      <EuiFlexItem grow={false} className="datasetSelect__footerItem">
        <EuiButton
          className="datasetSelect__createButton"
          data-test-subj="datasetSelectorAdvancedButton"
          iconType="plus"
          iconSide="left"
          size="s"
          fill
          onClick={() => {
            closePopover();
            const overlay = overlays?.openModal(
              toMountPoint(
                <AdvancedSelector
                  useConfiguratorV2
                  alwaysShowDatasetFields
                  signalType={(typeof signalType === 'string' && signalType) || undefined}
                  services={services}
                  showNonTimeFieldDatasets={showNonTimeFieldDatasets}
                  onSelect={async (query: Partial<Query>, saveDataset) => {
                    overlay?.close();
                    if (query?.dataset) {
                      try {
                        if (saveDataset) {
                          await datasetService.saveDataset(
                            query.dataset,
                            services,
                            (typeof signalType === 'string' && signalType) || undefined,
                            // Re-selection: reuse an existing dataset instead of failing on a dup.
                            true
                          );
                        } else {
                          await datasetService.cacheDataset(
                            query.dataset,
                            services,
                            false,
                            (typeof signalType === 'string' && signalType) || undefined
                          );
                        }
                        const dataView = await data.dataViews.get(
                          query.dataset.id,
                          query.dataset.type !== DEFAULT_DATA.SET_TYPES.INDEX_PATTERN
                        );

                        if (dataView) {
                          // Refresh datasets list if a new dataset was saved
                          if (saveDataset) {
                            // Convert dataView back to dataset to get the correct type
                            const updatedDataset = await dataViews.convertToDataset(dataView);
                            // Clear before selecting: the selection loads the saved data view back
                            // into the cache, and clearing after it would evict the view before
                            // the selection's query reads it.
                            dataViews.clearCache();
                            onSelect(updatedDataset);
                            await fetchDatasets();
                          } else {
                            onSelect(query.dataset);
                          }
                        }
                      } catch (error) {
                        services.notifications?.toasts.addError(error, {
                          title: i18n.translate('data.datasetSelect.errorTitle', {
                            defaultMessage: 'Error selecting dataset',
                          }),
                        });
                      }
                    }
                  }}
                  onCancel={() => overlay?.close()}
                  supportedTypes={supportedTypes}
                />
              ),
              {
                maxWidth: false,
                className: 'datasetSelect__advancedModal',
              }
            );
          }}
        >
          <FormattedMessage
            id="data.datasetSelect.createDatasetButton"
            defaultMessage="Create dataset"
          />
        </EuiButton>
      </EuiFlexItem>
      <EuiFlexItem grow={false} className="datasetSelect__footerItem">
        <EuiButton
          className="datasetSelect__viewDatasetsButton"
          data-test-subj="datasetSelectViewDatasetsButton"
          size="s"
          onClick={() => {
            closePopover();
            const overlay = overlays?.openModal(
              toMountPoint(
                <ViewDatasetsModal
                  datasets={datasets}
                  isLoading={isLoading}
                  onClose={() => overlay?.close()}
                  services={services}
                />
              ),
              {
                maxWidth: '800px',
                className: 'datasetSelect__viewDatasetsModal',
              }
            );
          }}
        >
          <FormattedMessage
            id="data.datasetSelect.viewDatasetsButton"
            defaultMessage="View datasets"
          />
        </EuiButton>
      </EuiFlexItem>
    </>
  );

  return (
    <EuiPopover
      className="datasetSelect"
      button={
        <EuiButtonEmpty
          className="datasetSelect__button"
          data-test-subj="datasetSelectButton"
          iconType="arrowDown"
          iconSide="right"
          size="xs"
          textProps={{ className: 'datasetSelect__textWrapper' }}
          onClick={togglePopover}
          isLoading={isLoading}
        >
          <EuiIcon type={datasetIcon} size="s" />
          <EuiText size="xs" className="datasetSelect__text">
            {datasetTitle}
          </EuiText>
        </EuiButtonEmpty>
      }
      isOpen={isOpen}
      closePopover={closePopover}
      anchorPosition={anchorPosition}
      panelPaddingSize="none"
    >
      <EuiPopoverTitle paddingSize="none">
        <EuiContextMenu
          className="datasetSelect__contextMenu"
          initialPanelId={0}
          panels={[
            {
              id: 0,
              items: [
                {
                  name: (
                    <EuiSplitPanel.Outer
                      className="datasetSelect__contextMenu"
                      hasBorder={false}
                      hasShadow={false}
                      direction="column"
                    >
                      <EuiSplitPanel.Inner paddingSize="none">
                        <EuiText size="s">
                          <h5>{datasetTitle}</h5>
                        </EuiText>
                      </EuiSplitPanel.Inner>
                      <EuiSplitPanel.Inner paddingSize="none">
                        <EuiText size="xs" color="subdued">
                          <small>
                            {(() => {
                              const parts = [];
                              if (selectedDataset?.dataSource?.title) {
                                parts.push(selectedDataset.dataSource.title);
                              } else if (selectedDataset) {
                                // For local data sources (no dataSourceRef), show "Local cluster"
                                parts.push(
                                  i18n.translate('data.datasetSelect.localCluster', {
                                    defaultMessage: 'Local cluster',
                                  })
                                );
                              }
                              if (selectedDataset?.timeFieldName) {
                                parts.push(
                                  i18n.translate('data.datasetSelect.timeField', {
                                    defaultMessage: 'Time field: {timeField}',
                                    values: { timeField: selectedDataset.timeFieldName },
                                  })
                                );
                              }
                              return parts.length > 0
                                ? parts.join(' • ')
                                : datasetTypeConfig?.title || DEFAULT_DATA.STRUCTURES.ROOT.title;
                            })()}
                          </small>
                        </EuiText>
                      </EuiSplitPanel.Inner>
                    </EuiSplitPanel.Outer>
                  ),
                  icon: <EuiIcon type={datasetIcon} size="s" />,
                },
                {
                  name: (
                    <EuiSelectable
                      className="datasetSelect__selectable"
                      data-test-subj="datasetSelectSelectable"
                      options={options}
                      singleSelection="always"
                      searchable={true}
                      isLoading={isLoading}
                      onChange={handleOptionChange}
                      renderOption={(option, searchValue) => {
                        // Searchable label is prepended with the label (title/display name) for better searching, this will strip it out.
                        const description =
                          option.searchableLabel && option.searchableLabel !== option.label
                            ? option.searchableLabel.slice(option.label.length)
                            : undefined;

                        return (
                          <EuiToolTip
                            display="block"
                            className="datasetSelect__tooltip"
                            position="right"
                            content={
                              <DatasetDetails
                                dataset={
                                  option.key ? datasets.find((d) => d.id === option.key) : undefined
                                }
                                isDefault={option.key ? option.key === defaultDatasetId : false}
                              />
                            }
                          >
                            <EuiDescriptionList
                              compressed
                              listItems={
                                description
                                  ? [
                                      {
                                        title: (
                                          <EuiText size="s">
                                            <small>
                                              <EuiHighlight search={searchValue}>
                                                {option.label}
                                              </EuiHighlight>
                                            </small>
                                          </EuiText>
                                        ),
                                        description: (
                                          <EuiText size="xs" color="subdued">
                                            <small>
                                              <EuiHighlight search={searchValue}>
                                                {description}
                                              </EuiHighlight>
                                            </small>
                                          </EuiText>
                                        ),
                                      },
                                    ]
                                  : []
                              }
                            />
                          </EuiToolTip>
                        );
                      }}
                      listProps={{
                        showIcons: false,
                        rowHeight: 50,
                      }}
                      searchProps={{
                        placeholder: i18n.translate('data.datasetSelect.searchPlaceholder', {
                          defaultMessage: 'Search',
                        }),
                        compressed: true,
                      }}
                    >
                      {(list, search) => (
                        <>
                          <div className="datasetSelect__searchContainer">{search}</div>
                          {list}
                        </>
                      )}
                    </EuiSelectable>
                  ),
                },
              ],
            },
          ]}
        />
      </EuiPopoverTitle>

      <EuiPopoverFooter paddingSize="none">
        <EuiFlexGroup
          justifyContent="spaceBetween"
          alignItems="center"
          responsive={false}
          gutterSize="s"
          className="datasetSelect__footer"
        >
          {/* Only a metrics-only picker (the Metrics page) gets the data-source footer; a mixed
              list (the in-context editor's logs + traces + metrics) can still create datasets. */}
          {signalType === CORE_SIGNAL_TYPES.METRICS ? metricsFooterContent : defaultFooterContent}
        </EuiFlexGroup>
      </EuiPopoverFooter>
    </EuiPopover>
  );
};

// eslint-disable-next-line import/no-default-export
export default DatasetSelect;
