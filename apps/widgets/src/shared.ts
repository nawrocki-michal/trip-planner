// The widget is one inlined file: only the display face (headings), Polish subsets.
// Body text uses the system font, which also blends with the host UI.
import '@fontsource/barlow-condensed/latin-700.css';
import '@fontsource/barlow-condensed/latin-ext-700.css';
import '@trip-planner/theme/styles.css';
import './widget.css';
import { App } from '@modelcontextprotocol/ext-apps';
import { h, replace } from '@trip-planner/dom';
import { t } from '@trip-planner/i18n';
import { themeCss } from '@trip-planner/theme';

/** What a widget gets from the host: the tool input (arguments) and the tool result. */
export interface ToolResult {
  content?: { type: string; text?: string }[];
  structuredContent?: Record<string, unknown>;
  /** Widget-only data the model never sees, e.g. the whole trip document. */
  _meta?: Record<string, unknown>;
  isError?: boolean;
}

export interface WidgetHandlers {
  onInput?: (args: Record<string, unknown>) => void;
  onResult: (result: ToolResult) => void;
}

export interface Widget {
  app: App;
  root: HTMLElement;
  /** Sends a user message to the conversation so the model continues. */
  say: (text: string) => Promise<void>;
  call: (name: string, args: Record<string, unknown>) => Promise<ToolResult>;
}

function applyHostTheme(theme: string | undefined) {
  if (theme === 'dark' || theme === 'light') document.documentElement.dataset.theme = theme;
}

export function startWidget(name: string, handlers: WidgetHandlers): Widget {
  const style = document.createElement('style');
  style.textContent = themeCss('rose', 'mountains');
  document.head.appendChild(style);
  const root = document.getElementById('root')!;
  replace(root, h('p', { class: 'note' }, t('w.loading')));

  const app = new App({ name: `trip-planner-${name}`, version: '0.1.0' });
  // Handlers must be set before connect(), otherwise the first notifications are missed.
  app.ontoolinput = (p) => handlers.onInput?.((p.arguments ?? {}) as Record<string, unknown>);
  app.ontoolresult = (p) => handlers.onResult(p as ToolResult);
  app.onhostcontextchanged = (ctx) => applyHostTheme(ctx.theme);
  void app.connect().then(() => {
    applyHostTheme(app.getHostContext()?.theme);
    app.setupSizeChangedNotifications();
  });

  return {
    app,
    root,
    say: async (text) => {
      await app.sendMessage({ role: 'user', content: [{ type: 'text', text }] });
    },
    call: async (tool, args) => (await app.callServerTool({ name: tool, arguments: args })) as ToolResult,
  };
}

/**
 * Quietly tells the model what happened in the widget (ui/update-model-context). Use it for
 * everything that does not need an answer now; best effort – hosts without it just skip.
 */
export async function tellModel(widget: Widget, text: string): Promise<void> {
  try {
    await widget.app.updateModelContext({ content: [{ type: 'text', text }] });
  } catch {
    // not supported by the host
  }
}

/**
 * Asks the model to act (only when it must write something, e.g. the plan). Hosts like
 * claude.ai put the message into the composer for the user to send, so say so under the button.
 */
export async function askModel(widget: Widget, text: string, status: HTMLElement): Promise<void> {
  await widget.say(text);
  status.textContent = t('w.sent_to_chat');
}

export function resultText(r: ToolResult): string {
  return (r.content ?? []).map((c) => c.text ?? '').join('\n');
}
