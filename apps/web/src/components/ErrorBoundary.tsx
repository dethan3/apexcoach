import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: unknown): State {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : '页面渲染遇到异常',
    };
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error('[ApexCoach ErrorBoundary]', error, info.componentStack);
  }

  handleReload = () => {
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) return this.props.children;

    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas px-5 text-fg">
        <div className="apple-card w-full max-w-sm p-6 text-center">
          <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-[#FA114F]/15 text-danger">
            <AlertTriangle className="size-6" aria-hidden="true" />
          </div>
          <h1 className="mt-4 text-lg font-black tracking-tight text-fg">页面暂时出错了</h1>
          <p className="mt-2 text-xs leading-relaxed text-muted">
            你的训练记录仍安全保存在本地数据库中。点击下方按钮重新加载即可恢复。
          </p>
          {this.state.message && (
            <p className="mt-3 rounded-xl bg-inset px-3 py-2 text-[11px] text-faint break-all">
              {this.state.message}
            </p>
          )}
          <button
            type="button"
            onClick={this.handleReload}
            className="volt-btn mt-5 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full px-5 text-sm font-black"
          >
            <RotateCcw className="size-4" aria-hidden="true" />
            <span>重新加载</span>
          </button>
        </div>
      </div>
    );
  }
}
