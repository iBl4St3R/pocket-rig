// Wyłączniki z telefonu. Sprawdzane przed każdym narzędziem asystenta, także tym bez pytania o zgodę.
import { readData, writeData } from './config.js';

export const limits = { control: true, write: true, ...readData('limits.json', {}) };
export function setLimit(name, on) {
  if (!['control', 'write'].includes(name) || typeof on !== 'boolean') throw new Error('Nieznany wyłącznik');
  limits[name] = on;
  writeData('limits.json', limits);
}
// Tylko odczyt: działa zawsze. Każde inne narzędzie, także dodane w przyszłości, podlega wyłącznikom.
const READ = new Set(['Read', 'Glob', 'Grep', 'WebSearch', 'WebFetch', 'ListAgents', 'ToolSearch', ...['gpu', 'system_stats', 'find_apps', 'list_windows', 'read_window', 'screenshot', 'list_agents', 'agent_activity', 'recent_commits'].map((t) => 'mcp__rig__' + t)]);
const WRITE = new Set(['Edit', 'Write', 'SendMessage', 'mcp__rig__save_site', 'mcp__rig__save_command']);
export function blocked(tool, l = limits) {
  if (READ.has(tool)) return null;
  if (WRITE.has(tool)) return l.write ? null : 'write';
  if (tool.startsWith('mcp__rig__')) return l.control ? null : 'control';
  return !l.write ? 'write' : !l.control ? 'control' : null; // polecenia systemowe mogą jedno i drugie
}
