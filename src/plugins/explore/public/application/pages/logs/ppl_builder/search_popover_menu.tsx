/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  EuiFieldSearch,
  EuiIcon,
  EuiLink,
  EuiLoadingSpinner,
  EuiPopover,
  EuiPopoverTitle,
  EuiToolTip,
} from '@elastic/eui';
import { i18n } from '@osd/i18n';
import { isImeComposing } from '../../../../../../../core/public/utils';
import { compareValueSuggestions } from './value_suggestion_order';

const SEARCH_DEBOUNCE_MS = 400;

export interface SearchMenuOption {
  key: string;
  label: React.ReactNode;
  description?: React.ReactNode;
  filterText?: string;
  group?: string;
  selected?: boolean;
  leadingIcon?: string;
  hint?: React.ReactNode;
  tooltip?: string;
  /** Shown but not choosable, its `tooltip` saying why. */
  disabled?: boolean;
  /** Show the label in the body font, not the code font, for text rather than an identifier. */
  plainLabel?: boolean;
  onSelect: () => void;
  dataTestSubj?: string;
}

export interface TriggerParts {
  anchor: React.ReactElement;
  leading?: React.ReactNode;
  wrapperClassName?: string;
}

interface SearchPopoverMenuProps {
  options: SearchMenuOption[];
  /** `isOpen` is for the anchor's `aria-expanded`. */
  trigger: (toggle: () => void, isOpen: boolean) => TriggerParts;
  checkable?: boolean;
  /** Whether the list is announced as a multi-select. Defaults to `checkable`: a checked list is one. */
  multiSelect?: boolean;
  allowCreate?: {
    onCreate: (value: string) => void;
    dataTestSubj?: string;
  };
  keepOpenOnSelect?: boolean;
  // Open and focus the search box once on mount.
  autoOpen?: boolean;
  onOpen?: () => void;
  // Debounced trimmed search text for server-side option fetches; empty string signals "cleared".
  onSearchChange?: (search: string) => void;
  // Server-side fetch in flight: drives the search-box spinner and "Loading…" row.
  loading?: boolean;
  /** The options could not be loaded: says so, with a retry, and still takes a typed value. */
  error?: { message: string; retryLabel: string; onRetry: () => void };
  // Reorder filtered options by how well they match the typed text (prefix first,
  // then shortest). Off by default so semantic lists (operators, fields) keep their order.
  rankByQuery?: boolean;
  searchPlaceholder: string;
  emptyMessage: string;
  /** A small-caps label over the list, such as "Slower than", when the menu edits one value. */
  title?: string;
  searchDataTestSubj?: string;
  /** A short, fixed list needs no search box. On by default. */
  searchable?: boolean;
}

const getItems = (list: HTMLElement | null): HTMLElement[] =>
  list ? Array.from(list.querySelectorAll<HTMLElement>('[role="option"]')) : [];

const focusItem = (
  list: HTMLElement | null,
  where: 'next' | 'previous' | 'first' | 'last',
  current = -1
) => {
  const items = getItems(list);
  if (!items.length) return;
  const index =
    where === 'first'
      ? 0
      : where === 'last'
        ? items.length - 1
        : where === 'next'
          ? Math.min(current + 1, items.length - 1)
          : Math.max(current - 1, 0);
  items[index].focus();
};

export const SearchPopoverMenu: React.FC<SearchPopoverMenuProps> = ({
  options,
  trigger,
  checkable,
  multiSelect,
  allowCreate,
  keepOpenOnSelect,
  autoOpen,
  onOpen,
  onSearchChange,
  loading,
  error,
  rankByQuery,
  searchPlaceholder,
  emptyMessage,
  title,
  searchDataTestSubj,
  searchable = true,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const firstMatchRef = useRef<SearchMenuOption | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (autoOpen) {
      setIsOpen(true);
      onOpen?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Debounce so a keystroke burst fires at most one fetch; ref avoids re-arming
  // the timer when the parent passes a new callback identity.
  const onSearchChangeRef = useRef(onSearchChange);
  onSearchChangeRef.current = onSearchChange;
  const changeSearch = (next: string) => {
    setSearch(next);
    if (!onSearchChangeRef.current) return;
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    searchTimerRef.current = setTimeout(() => {
      onSearchChangeRef.current?.(next.trim());
    }, SEARCH_DEBOUNCE_MS);
  };
  const searchTimerRef = useRef<ReturnType<typeof setTimeout>>();
  useEffect(
    () => () => {
      if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    },
    []
  );

  const close = () => {
    setIsOpen(false);
    setSearch('');
  };
  const toggleOpen = () =>
    setIsOpen((o) => {
      if (!o) onOpen?.();
      return !o;
    });

  const selectOption = (option: SearchMenuOption) => {
    if (option.disabled) return;
    option.onSelect();
    // On multi-select, clear via changeSearch (not setSearch) so a server-side
    // source restores its unfiltered list.
    if (keepOpenOnSelect) changeSearch('');
    else close();
  };
  const create = (value: string) => {
    allowCreate?.onCreate(value);
    if (keepOpenOnSelect) setSearch('');
    else close();
  };

  const { filtered, allowCreateNow } = useMemo(() => {
    firstMatchRef.current = null;
    const q = search.trim().toLowerCase();
    const items = options.filter((o) => (o.filterText ?? o.key).toLowerCase().includes(q));
    if (rankByQuery && q) {
      const compare = compareValueSuggestions(q);
      items.sort((a, b) => compare(a.filterText ?? a.key, b.filterText ?? b.key));
    }
    firstMatchRef.current = items[0] ?? null;
    const exact = options.some((o) => (o.filterText ?? o.key).toLowerCase() === q);
    return { filtered: items, allowCreateNow: !!allowCreate && q.length > 0 && !exact };
  }, [search, options, allowCreate, rankByQuery]);

  const applyFirst = () => {
    const q = search.trim();
    if (firstMatchRef.current) selectOption(firstMatchRef.current);
    else if (allowCreate && q) create(q);
  };

  const { anchor, leading, wrapperClassName } = trigger(toggleOpen, isOpen);

  // Arrow keys move through the options, as in any listbox; Up from the first goes back to the
  // search box.
  const onListKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const keys: Record<string, 'next' | 'previous' | 'first' | 'last'> = {
      ArrowDown: 'next',
      ArrowUp: 'previous',
      Home: 'first',
      End: 'last',
    };
    const move = keys[e.key];
    if (!move) return;
    e.preventDefault();
    const items = getItems(listRef.current);
    const index = items.indexOf(document.activeElement as HTMLElement);
    if (move === 'previous' && index <= 0 && searchable) {
      listRef.current?.closest('.plqFnPopover')?.querySelector<HTMLElement>('input')?.focus();
      return;
    }
    focusItem(listRef.current, move, index);
  };

  const renderRow = (option: SearchMenuOption) => {
    // An option that is off says why to a screen reader too, not only in a tooltip on hover.
    const reasonId = option.disabled && option.tooltip ? `plqReason-${option.key}` : null;
    const asFieldOption = checkable || !!option.leadingIcon;
    const button = (
      <button
        key={option.key}
        type="button"
        className={`plqFnPopover__item${asFieldOption ? ' plqFieldOption' : ''}${
          option.disabled ? ' plqFnPopover__item--disabled' : ''
        }`}
        // Not natively disabled, which would take it out of the tab order and its reason with it.
        role="option"
        aria-selected={checkable ? !!option.selected : undefined}
        aria-disabled={option.disabled}
        aria-describedby={reasonId ?? undefined}
        onClick={() => selectOption(option)}
        data-test-subj={option.dataTestSubj}
      >
        {option.leadingIcon ? (
          <EuiIcon type={option.leadingIcon} size="s" className="plqFieldOption__check" />
        ) : (
          checkable && (
            <EuiIcon
              type="check"
              size="s"
              className={`plqFieldOption__check${
                option.selected ? '' : ' plqFieldOption__check--hidden'
              }`}
            />
          )
        )}
        {option.description != null ? (
          <span
            className={`plqFnPopover__labeled${
              option.plainLabel ? ' plqFnPopover__labeled--plain' : ''
            }`}
          >
            <strong>{option.label}</strong>
            <span className="plqFnPopover__desc">{option.description}</span>
          </span>
        ) : (
          option.label
        )}
        {option.hint != null && <span className="plqFieldOption__hint">{option.hint}</span>}
      </button>
    );
    if (!option.tooltip) return button;
    return (
      <EuiToolTip key={option.key} content={option.tooltip} position="right">
        {/* A disabled button gets no pointer events, so the tooltip hangs on a wrapper. */}
        {option.disabled ? (
          <span className="plqFnPopover__disabledWrap">
            {button}
            <span id={reasonId ?? undefined} className="euiScreenReaderOnly">
              {option.tooltip}
            </span>
          </span>
        ) : (
          button
        )}
      </EuiToolTip>
    );
  };

  const renderListBody = () => {
    if (loading && filtered.length === 0) {
      return (
        <div className="plqFnPopover__empty plqFnPopover__loading">
          <EuiLoadingSpinner size="s" />
          {i18n.translate('explore.pplBuilder.loadingValues', {
            defaultMessage: 'Loading…',
          })}
        </div>
      );
    }
    const errorRow = error ? (
      <div className="plqFnPopover__empty" role="alert" data-test-subj="pplBuilderMenuError">
        {error.message}{' '}
        <EuiLink onClick={error.onRetry} data-test-subj="pplBuilderMenuRetry">
          {error.retryLabel}
        </EuiLink>
      </div>
    ) : null;
    if (filtered.length === 0 && !allowCreateNow) {
      return errorRow ?? <div className="plqFnPopover__empty">{emptyMessage}</div>;
    }
    return (
      <>
        {errorRow}
        {filtered.map((option, i) => {
          const header =
            option.group && option.group !== filtered[i - 1]?.group ? (
              <div key={`${option.group}-header`} className="plqFnPopover__group">
                {option.group}
              </div>
            ) : null;
          return (
            <React.Fragment key={option.key}>
              {header}
              {renderRow(option)}
            </React.Fragment>
          );
        })}
        {allowCreateNow && (
          <button
            type="button"
            className="plqFnPopover__item plqFieldOption"
            onClick={() => create(search.trim())}
            data-test-subj={allowCreate?.dataTestSubj}
          >
            <EuiIcon type="plus" size="s" className="plqFieldOption__check" />
            {search.trim()}
          </button>
        )}
      </>
    );
  };

  const popover = (
    <EuiPopover
      button={anchor}
      isOpen={isOpen}
      closePopover={close}
      panelPaddingSize="none"
      anchorPosition="downLeft"
      panelClassName="plqFnPopover"
    >
      {searchable && (
        <EuiPopoverTitle paddingSize="s">
          <EuiFieldSearch
            compressed
            autoFocus
            isLoading={loading}
            value={search}
            onChange={(e) => changeSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !isImeComposing(e)) applyFirst();
              if (e.key === 'Escape') close();
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                focusItem(listRef.current, 'first');
              }
            }}
            placeholder={searchPlaceholder}
            data-test-subj={searchDataTestSubj}
          />
        </EuiPopoverTitle>
      )}
      {title && <div className="plqFnPopover__title">{title}</div>}
      <div
        ref={listRef}
        className="plqFnPopover__list"
        role="listbox"
        tabIndex={-1}
        aria-multiselectable={(multiSelect ?? checkable) || undefined}
        onKeyDown={onListKeyDown}
      >
        {renderListBody()}
      </div>
    </EuiPopover>
  );

  if (!leading && !wrapperClassName) return popover;
  return (
    <span className={wrapperClassName}>
      {leading}
      {popover}
    </span>
  );
};
