/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { EuiButtonEmpty, EuiLoadingSpinner, EuiText } from '@elastic/eui';
import { FormattedMessage } from '@osd/i18n/react';
import { PPLAnalyzePanel } from '../../../../data/public';
import type { AnalyzeQuery } from './use_analyze_query';

/** What Inspect query shows in place of the results: a spinner with Cancel, then the analysis. */
export const AnalyzeResultPane = ({ isLoading, result, close }: AnalyzeQuery) =>
  isLoading ? (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        height: '100%',
        gap: 12,
      }}
    >
      <EuiLoadingSpinner size="xl" />
      <EuiText size="s" color="subdued">
        <FormattedMessage
          id="explore.logsPage.analyze.running"
          defaultMessage="Running query analysis…"
        />
      </EuiText>
      <EuiButtonEmpty
        size="s"
        color="danger"
        iconType="cross"
        onClick={close}
        data-test-subj="analyzeCancelButton"
      >
        <FormattedMessage id="explore.logsPage.analyze.cancel" defaultMessage="Cancel" />
      </EuiButtonEmpty>
    </div>
  ) : (
    <div style={{ overflowY: 'auto', height: '100%' }}>
      {/* `result` is set whenever the pane is shown and nothing is loading. */}
      <PPLAnalyzePanel analyzeResult={result!} onClose={close} />
    </div>
  );
