// Minimal MCP Apps host for e2e tests: loads a built widget into an iframe and plays
// a tool input + result into it, recording what the widget sends back.
import { AppBridge, PostMessageTransport } from '@modelcontextprotocol/ext-apps/app-bridge';

type Log = { type: 'message' | 'call' | 'link' | 'context'; params: unknown }[];
declare global {
  interface Window {
    hostLog: Log;
    /** Set by a test: forwards tool calls without a canned answer to the real MCP server. */
    callServer?: (name: string, args: unknown) => Promise<unknown>;
    /** Like claude.ai: 'drop' = the message never reaches the chat (host answers isError). */
    messageMode?: 'deliver' | 'drop';
    mountWidget: (
      html: string,
      input: Record<string, unknown>,
      result: unknown,
      calls?: Record<string, unknown>,
      theme?: 'light' | 'dark',
    ) => Promise<void>;
  }
}

window.hostLog = [];
window.mountWidget = async (html, input, result, calls = {}, theme = 'light') => {
  const iframe = document.getElementById('w') as HTMLIFrameElement;
  const loaded = new Promise((r) => iframe.addEventListener('load', r, { once: true }));
  iframe.srcdoc = html;
  await loaded;
  const bridge = new AppBridge(
    null,
    { name: 'test-host', version: '1.0.0' },
    { openLinks: {}, serverTools: {}, updateModelContext: {} },
    { hostContext: { theme } },
  );
  bridge.onmessage = async (params) => {
    window.hostLog.push({ type: 'message', params });
    return window.messageMode === 'drop' ? { isError: true } : {};
  };
  bridge.onupdatemodelcontext = async (params) => {
    window.hostLog.push({ type: 'context', params });
    return {};
  };
  bridge.onopenlink = async (params) => {
    window.hostLog.push({ type: 'link', params });
    return {};
  };
  bridge.oncalltool = async (params) => {
    window.hostLog.push({ type: 'call', params });
    if (calls[params.name]) return calls[params.name] as never;
    if (window.callServer) return (await window.callServer(params.name, params.arguments ?? {})) as never;
    return { content: [{ type: 'text', text: 'ok' }] } as never;
  };
  bridge.oninitialized = () => {
    void bridge.sendToolInput({ arguments: input });
    void bridge.sendToolResult(result as never);
  };
  await bridge.connect(new PostMessageTransport(iframe.contentWindow!, iframe.contentWindow!));
};
