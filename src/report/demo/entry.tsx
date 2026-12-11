import { createRoot } from 'react-dom/client';
import { Report, type ReportViewProps } from '../Report';
import demoData from './demo-data.json';

declare global {
  function acquireVsCodeApi(): { postMessage(msg: unknown): void };
  interface Window {
    __SAST_REPORT__?: ReportViewProps;
  }
}

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot') === '1';
if (shot) document.body.classList.add('shot');

// 双渲染的唯一分叉点：webview 由宿主注入数据与"打开文件"回调；静态页读打包进去的 demo 数据
const injected = window.__SAST_REPORT__;
const hostApi = typeof acquireVsCodeApi === 'function' ? acquireVsCodeApi() : undefined;

const props: ReportViewProps = injected ?? (demoData as ReportViewProps);
const onOpenFile =
  injected !== undefined && hostApi !== undefined
    ? (file: string, line: number) => {
        hostApi.postMessage({ type: 'open', file, line });
      }
    : undefined;
const onOpenDoc =
  injected !== undefined && hostApi !== undefined
    ? (docUrl: string) => {
        hostApi.postMessage({ type: 'openDoc', docUrl });
      }
    : undefined;

const container = document.getElementById('root');
if (container === null) throw new Error('#root 不存在');

createRoot(container).render(
  <Report
    {...props}
    shot={shot}
    {...(onOpenFile !== undefined ? { onOpenFile } : {})}
    {...(onOpenDoc !== undefined ? { onOpenDoc } : {})}
  />,
);
