// Registry dei widget con metadati e stato abilitazione.
import { getDefault } from './schema.js';
import { getAppStore } from './store.js';

function leftWidget(id, labelKey) {
  return Object.freeze({
    id,
    column: 'left',
    enabledKey: `${id}_enabled`,
    defaultEnabled: getDefault(`${id}_enabled`) === true,
    sectionId: `${id}-section`,
    heightKey: `widget-height-${id}-section`,
    labelKey
  });
}

function centerTab(id, labelKey) {
  return Object.freeze({
    id,
    column: 'center',
    enabledKey: 'central_tabs_enabled',
    enabledValue: id,
    defaultEnabled: Array.isArray(getDefault('central_tabs_enabled'))
      && getDefault('central_tabs_enabled').includes(id),
    labelKey
  });
}

const WIDGET_LIST = [
  leftWidget('weather', 'widget.weather'),
  leftWidget('chat', 'widget.chat'),
  leftWidget('pomodoro', 'widget.pomodoro'),
  leftWidget('countdown', 'widget.countdown'),
  leftWidget('sysmonitor', 'widget.sysmonitor'),
  leftWidget('stocks', 'widget.stocks'),
  leftWidget('converter', 'widget.converter'),
  centerTab('calendar', 'widget.calendar'),
  centerTab('rss', 'widget.rss'),
  centerTab('game', 'widget.game')
];

export const WIDGETS = Object.freeze(Object.fromEntries(
  WIDGET_LIST.map((widget) => [widget.id, widget])
));

function tryGetStore() {
  try {
    return getAppStore();
  } catch (_err) {
    return null;
  }
}

export function listWidgets(column) {
  if (!column) return [...WIDGET_LIST];
  return WIDGET_LIST.filter((widget) => widget.column === column);
}

export function getWidget(id) {
  return WIDGETS[id] || null;
}

export function isWidgetEnabled(id) {
  const widget = getWidget(id);
  if (!widget) return false;

  const store = tryGetStore();
  if (widget.column === 'center') {
    const enabledList = store
      ? store.get(widget.enabledKey)
      : getDefault(widget.enabledKey);
    return Array.isArray(enabledList) && enabledList.includes(widget.enabledValue || widget.id);
  }

  const enabled = store ? store.get(widget.enabledKey) : getDefault(widget.enabledKey);
  return Boolean(enabled);
}

export function getWidgetDefaultHeight(id) {
  const widget = getWidget(id);
  const heightKey = widget && widget.heightKey
    ? widget.heightKey
    : `widget-height-${id}-section`;
  const fallback = getDefault(heightKey);
  return typeof fallback === 'string' && fallback !== '' ? fallback : '200px';
}
