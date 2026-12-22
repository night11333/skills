// 한 화면에서 오류가 나도 메뉴·다른 화면은 계속 쓸 수 있게 막아 준다.
import { Component, type ReactNode } from 'react'

interface State {
  error: Error | null
}

/** 프로그램을 새로 깔고 나면 예전 화면 파일을 못 찾는다 → 새로고침하면 된다 */
const isChunkError = (e: Error) => /dynamically imported module|Importing a module script failed|Failed to fetch|ChunkLoadError/i.test(e.message)

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error) {
    console.error('[화면 오류]', error)
  }

  render() {
    const { error } = this.state
    if (!error) return this.props.children
    const chunk = isChunkError(error)
    return (
      <div className="mx-auto max-w-lg py-16 text-center">
        <h1 className="text-lg font-semibold text-slate-900">{chunk ? '프로그램이 새로 바뀌었어요' : '이 화면을 여는 중에 문제가 생겼어요'}</h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-500">
          {chunk ? '새로고침하면 바뀐 화면으로 열려요.' : '새로고침해도 계속되면 어떤 화면에서 무엇을 눌렀는지 적어 관리자에게 알려 주세요. 입력한 자료는 저장된 것까지 안전해요.'}
        </p>
        {!chunk && <p className="mx-auto mt-3 max-w-md rounded-lg bg-sand-100 px-3 py-2 font-mono text-xs break-all text-slate-600">{error.message}</p>}
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="mt-5 inline-flex h-9 items-center rounded-lg bg-brand-800 px-4 text-sm font-medium text-white hover:bg-brand-900"
        >
          새로고침
        </button>
      </div>
    )
  }
}
