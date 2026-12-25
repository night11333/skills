// 없는 주소나 없는 메뉴를 열었을 때 보여 준다.
export function NotFound() {
  return (
    <div className="mx-auto max-w-lg py-16 text-center">
      <h1 className="text-lg font-semibold text-slate-900">찾는 화면이 없어요</h1>
      <p className="mt-2 text-sm leading-relaxed text-slate-500">주소를 다시 확인하거나 메뉴에서 골라 주세요.</p>
    </div>
  )
}
