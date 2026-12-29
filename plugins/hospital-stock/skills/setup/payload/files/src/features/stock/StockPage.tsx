// 재고·발주 > 재고 현황: 품목마다 현재고, 쓸 수 있는 재고, 상태, 사용량, 유효기간을 보여 준다.
// 현재고는 DB가 재고 기록에서 센 값이다(보기 stock_levels). 수량은 직원 이상이 보고, 단가와 재고 금액은 병원 설정에서 정한 사람만 본다(DB가 가른다).
import { Download, Plus } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Badge, Button, Card, Checkbox, Empty, ErrorNote, Field, Input, KV, Loading, Modal, Note, PageHeader, Select, Stat, Tabs, Toolbar, useToast } from '@/components/ui'
import { CONTROLLED_NOTE, expiryLevel, type ManualKind } from '@/domain/stock'
import { dateKo, won } from '@/lib/format'
import { downloadExcelSheets } from '@/lib/readTable'
import { useStockBoard, useStockChecks, useStockItemCheck, useStockTxOfItem, type BoardRow } from '@/lib/stock'
import { explain } from '@/lib/supabase'
import { EXPIRY_NOTE, ExpiryBadge, KIND_TONE, QtyInput, STOCK_VALUE_NOTE, StockStatusBadge, TxModal, parseQty, qty, qtyUnit, stamp } from './shared'

type Tab = 'all' | 'negative' | 'low' | 'expiry' | 'controlled'

export default function StockPage() {
  const board = useStockBoard()
  const { rights, today } = board
  const [params] = useSearchParams()
  const [tab, setTab] = useState<Tab>(params.get('tab') === 'negative' ? 'negative' : 'all')
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [withInactive, setWithInactive] = useState(false)
  const [detail, setDetail] = useState<string | null>(null)
  const [tx, setTx] = useState<{ itemId?: string; kind?: ManualKind } | null>(null)

  const active = useMemo(() => board.rows.filter((r) => r.item.active), [board.rows])
  const low = active.filter((r) => r.status === '없음' || r.status === '부족')
  const expiring = active.filter((r) => r.expiry !== null || r.expired > 0)
  const controlled = active.filter((r) => r.item.controlled)
  const negative = active.filter((r) => r.qty < 0)
  const total = active.reduce((s, r) => s + (r.value ?? 0), 0)
  const categories = useMemo(() => [...new Set(board.rows.map((r) => r.item.category))], [board.rows])

  const base = tab === 'negative' ? negative : tab === 'low' ? low : tab === 'expiry' ? expiring : tab === 'controlled' ? controlled : withInactive ? board.rows : active
  const key = search.trim().toLowerCase()
  const list = base.filter((r) => (!category || r.item.category === category) && (!key || `${r.item.name} ${r.item.code ?? ''} ${r.item.location ?? ''}`.toLowerCase().includes(key)))
  const detailRow = board.rows.find((r) => r.item.id === detail) ?? null

  async function download() {
    const header = ['분류', '품목명', '규격', '단위', '현재고', '유효기간 지난 수량', '쓸 수 있는 재고', '최소 재고', '적정 재고', '상태', '최근 30일 사용량', '남은 일수', '가장 가까운 유효기간', '입고 대기', '거래처', '보관 위치', ...(rights.cost ? ['단가', '재고 금액'] : [])]
    const rows = list.map((r) => [
      r.item.category,
      r.item.name,
      r.item.spec ?? '',
      r.item.unit,
      r.qty,
      r.expired,
      r.usable,
      r.item.min_qty ?? '',
      r.item.target_qty ?? '',
      r.status,
      r.use30,
      r.daysCover ?? '',
      r.nearest?.expiry_date ?? '',
      r.onOrder || '',
      r.item.vendor_name ?? '',
      r.item.location ?? '',
      ...(rights.cost ? [r.unitCost || '', r.unitCost ? (r.value ?? '') : ''] : []),
    ])
    await downloadExcelSheets(`재고현황_${today}.xlsx`, [{ name: '재고 현황', header, rows }])
  }

  return (
    <>
      <PageHeader
        title="재고 현황"
        sub={`${dateKo(today, true)} 기준이에요. 현재고는 입고·출고 기록과 진료 목록으로 뺀 재료에서 계산해요.`}
        actions={
          <>
            <Button icon={<Download className="h-4 w-4" />} onClick={() => void download()} disabled={list.length === 0}>
              엑셀로 내려받기
            </Button>
            {rights.write && (
              <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setTx({})} disabled={active.length === 0}>
                입출고 넣기
              </Button>
            )}
          </>
        }
      />
      <ErrorNote error={board.error ? explain(board.error) : null} />
      {board.isLoading ? (
        <Loading />
      ) : (
        <>
          <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="쓰는 품목" value={`${active.length}개`} sub={rights.manage ? <Link to="/stock/items" className="underline">품목 관리</Link> : undefined} />
            <Stat label="재고 없음·부족" value={`${low.length}개`} tone={low.length ? 'bad' : 'neutral'} sub={`없음 ${low.filter((r) => r.status === '없음').length}개 · 부족 ${low.filter((r) => r.status === '부족').length}개`} onClick={() => setTab('low')} />
            <Stat label="유효기간 알림" value={`${expiring.length}개`} tone={expiring.length ? 'warn' : 'neutral'} sub={`${rights.rules.expiry_days}일 안에 지나거나 이미 지난 품목`} onClick={() => setTab('expiry')} />
            {rights.cost ? <Stat label="재고 금액(어림)" value={won(total)} sub="수량 × 가장 최근 입고 단가" /> : <Stat label="발주 필요" value={`${board.reorder.need.length}개`} tone={board.reorder.need.length ? 'warn' : 'neutral'} sub={`입고 대기 ${board.reorder.waiting.length}개`} />}
          </div>
          {rights.write && board.reorder.need.length > 0 && (
            <Note tone="warn" className="mb-3">
              발주가 필요한 품목이 {board.reorder.need.length}개 있어요({board.reorder.need.slice(0, 3).map((r) => r.item.name).join(', ')}
              {board.reorder.need.length > 3 ? ' 등' : ''}).{' '}
              <Link to="/stock/reorder" className="font-medium underline">
                발주 필요 품목 보기
              </Link>
            </Note>
          )}
          {negative.length > 0 && (
            <Note tone="error" className="mb-3">
              장부 재고가 0보다 작은 품목이 {negative.length}개 있어요({negative.slice(0, 3).map((r) => r.item.name).join(', ')}
              {negative.length > 3 ? ' 등' : ''}). 빠뜨린 입고가 있거나 쓴 양을 많이 적었을 수 있어요. 입고를 넣거나 재고 실사로 맞춰 주세요.{' '}
              {tab !== 'negative' && (
                <button type="button" className="font-medium underline" onClick={() => setTab('negative')}>
                  모아 보기
                </button>
              )}
            </Note>
          )}
          <Toolbar>
            <Tabs
              value={tab}
              onChange={setTab}
              items={[
                { value: 'all', label: '전체' },
                ...(negative.length || tab === 'negative' ? [{ value: 'negative' as Tab, label: '0보다 작음', count: negative.length }] : []),
                { value: 'low', label: '없음·부족', count: low.length },
                { value: 'expiry', label: '유효기간', count: expiring.length },
                ...(controlled.length ? [{ value: 'controlled' as Tab, label: '마약류·향정' }] : []),
              ]}
            />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="품목명, 코드, 위치로 찾기" className="w-52!" />
            <Select value={category} onChange={(e) => setCategory(e.target.value)} className="w-36!">
              <option value="">모든 분류</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
            {tab === 'all' && <Checkbox checked={withInactive} onChange={setWithInactive} label="쓰지 않는 품목도 보기" />}
            <span className="ml-auto text-sm text-slate-500">{list.length}개</span>
          </Toolbar>
          {tab === 'controlled' && (
            <Note tone="warn" className="mb-3">
              {CONTROLLED_NOTE} 총괄실장 이상은 품목을 눌러 '관리자 확인'을 남길 수 있어요.
            </Note>
          )}
          <Card className="overflow-x-auto">
            {list.length === 0 ? (
              <Empty>{board.rows.length === 0 ? (rights.manage ? "품목이 없어요. '품목 관리'에서 품목을 먼저 넣어 주세요." : '품목이 없어요.') : '조건에 맞는 품목이 없어요.'}</Empty>
            ) : (
              <table className="w-full min-w-[980px] text-sm">
                <thead>
                  <tr className="border-b border-sand-200 text-left text-xs text-slate-500">
                    {['분류', '품목명', '현재고', '최소 재고', '상태', '30일 사용량', '남은 일수', '유효기간', ...(rights.cost ? ['단가', '재고 금액'] : []), '보관 위치', ''].map((h, i) => (
                      <th key={i} className={`px-3 py-2.5 font-medium whitespace-nowrap ${['현재고', '최소 재고', '30일 사용량', '남은 일수', '단가', '재고 금액'].includes(h) ? 'text-right' : ''}`}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-sand-100">
                  {list.map((r) => (
                    <tr key={r.item.id} className={r.qty < 0 && r.item.active ? 'cursor-pointer bg-red-50 hover:bg-red-100' : r.item.active ? 'cursor-pointer hover:bg-sand-50' : 'cursor-pointer text-slate-400 hover:bg-sand-50'} onClick={() => setDetail(r.item.id)}>
                      <td className="px-3 py-2.5 whitespace-nowrap">{r.item.category}</td>
                      <td className="min-w-[11rem] px-3 py-2.5">
                        <span className="font-medium text-slate-900">{r.item.name}</span>
                        {r.item.spec && <span className="ml-1 text-xs text-slate-500">{r.item.spec}</span>}
                        <span className="ml-1.5 inline-flex flex-wrap gap-1 align-middle">
                          {r.item.controlled && <Badge tone="violet">마약류·향정</Badge>}

                          {!r.item.active && <Badge>쓰지 않음</Badge>}
                          {r.onOrder > 0 && <Badge tone="sand">입고 대기 {qty(r.onOrder)}</Badge>}
                        </span>
                      </td>
                      <td className={`tabular px-3 py-2.5 text-right font-semibold whitespace-nowrap ${r.qty < 0 ? 'text-red-600' : 'text-slate-900'}`}>
                        {qtyUnit(r.qty, r.item.unit)}
                        {r.expired > 0 && <div className="text-xs font-normal text-red-600">쓸 수 있는 재고 {qtyUnit(r.usable, r.item.unit)}</div>}
                      </td>
                      <td className="tabular px-3 py-2.5 text-right whitespace-nowrap text-slate-600">{qty(r.item.min_qty)}</td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <StockStatusBadge status={r.status} />
                      </td>
                      <td className="tabular px-3 py-2.5 text-right whitespace-nowrap text-slate-600">{r.use30 ? qty(r.use30) : ''}</td>
                      <td className="tabular px-3 py-2.5 text-right whitespace-nowrap text-slate-600">{r.daysCover === null ? '' : `${r.daysCover}일`}</td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        {r.nearest?.expiry_date && <span className="tabular mr-1.5 text-xs text-slate-600">{r.nearest.expiry_date}</span>}
                        <ExpiryBadge level={r.expiry} lot={r.nearest} />
                      </td>
                      {rights.cost && (
                        <>
                          <td className="tabular px-3 py-2.5 text-right whitespace-nowrap text-slate-600">{r.unitCost ? won(r.unitCost) : ''}</td>
                          <td className="tabular px-3 py-2.5 text-right whitespace-nowrap">{r.value ? won(r.value) : ''}</td>
                        </>
                      )}
                      <td className="px-3 py-2.5 text-xs whitespace-nowrap text-slate-500">{r.item.location}</td>
                      <td className="px-3 py-2 text-right whitespace-nowrap">
                        <Button size="sm" onClick={() => setDetail(r.item.id)}>
                          자세히
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
          <Note className="mt-4">
            상태는 쓸 수 있는 재고로 정해요. 0 이하이면 '재고 없음', 최소 재고 이하이면 '부족', 최소 재고의 1.5배 이하이면 '주의'예요. 남은 일수는 최근 30일에 쓴 속도로 어림한 값이에요. {EXPIRY_NOTE}
            {rights.cost ? ` ${STOCK_VALUE_NOTE}` : ''}
          </Note>
        </>
      )}
      {detailRow && (
        <DetailModal
          row={detailRow}
          rights={rights}
          onClose={() => setDetail(null)}
          onTx={(kind) => {
            setDetail(null)
            setTx({ itemId: detailRow.item.id, kind })
          }}
        />
      )}
      {tx && <TxModal rows={board.rows} today={today} initial={tx} onClose={() => setTx(null)} />}
    </>
  )
}

function DetailModal({ row, rights, onClose, onTx }: { row: BoardRow; rights: ReturnType<typeof useStockBoard>['rights']; onClose: () => void; onTx: (kind: ManualKind) => void }) {
  const { item } = row
  const txs = useStockTxOfItem(item.id)
  const checks = useStockChecks(item.controlled)
  const check = useStockItemCheck()
  const toast = useToast()
  const [actual, setActual] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const myChecks = (checks.data ?? []).filter((c) => c.item_id === item.id).slice(0, 5)

  async function saveCheck() {
    const n = parseQty(actual)
    if (n === null || !Number.isFinite(n) || n < 0) return setError('다시 센 수량을 0 이상의 숫자로 넣어 주세요.')
    setError(null)
    try {
      await check.mutateAsync({ itemId: item.id, actual: n, note: note.trim() })
      toast.ok('관리자 확인을 남겼어요.')
      setActual('')
      setNote('')
    } catch (e) {
      setError(explain(e))
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={item.name}
      sub={[item.category, item.spec, item.code].filter(Boolean).join(' · ')}
      size="lg"
      footer={
        <>
          {rights.write && item.active && (
            <>
              <Button onClick={() => onTx('입고')}>입고 넣기</Button>
              <Button onClick={() => onTx('사용')}>사용 넣기</Button>
              <Button onClick={() => onTx('폐기')}>폐기 넣기</Button>
            </>
          )}
          <Button variant="primary" onClick={onClose}>
            닫기
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <KV
            items={[
              ['현재고(장부)', qtyUnit(row.qty, item.unit)],
              ['쓸 수 있는 재고', qtyUnit(row.usable, item.unit)],
              ['최소 재고', item.min_qty === null ? '정하지 않음' : qtyUnit(item.min_qty, item.unit)],
              ['적정 재고', item.target_qty === null ? '정하지 않음' : qtyUnit(item.target_qty, item.unit)],
              ['발주 단위', item.order_unit === null ? '1' : qty(item.order_unit)],
            ]}
          />
          <KV
            items={[
              ['최근 30일 사용량', qtyUnit(row.use30, item.unit)],
              ['최근 90일 사용량', qtyUnit(row.use90, item.unit)],
              ['거래처', item.vendor_name ?? ''],
              ['보관 위치', item.location ?? ''],
              ...(rights.cost ? ([['단가 · 재고 금액', `${won(row.unitCost ?? 0)} · ${won(row.value ?? 0)}`]] as [string, string][]) : []),
            ]}
          />
        </div>
        {item.memo && <p className="rounded-xl bg-sand-50 px-3.5 py-2.5 text-sm whitespace-pre-line text-slate-700">{item.memo}</p>}

        <section>
          <h3 className="mb-2 text-sm font-semibold text-slate-900">유효기간별 남은 수량</h3>
          {row.lots.length === 0 ? (
            <p className="text-sm text-slate-500">남은 재고가 없거나 입고 기록이 없어요.</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-sand-200 text-left text-xs text-slate-500">
                  <th className="px-2 py-2 font-medium">유효기간</th>
                  <th className="px-2 py-2 font-medium">제조번호</th>
                  <th className="px-2 py-2 font-medium">입고한 날</th>
                  <th className="px-2 py-2 text-right font-medium">남은 수량</th>
                  <th className="px-2 py-2 font-medium" />
                </tr>
              </thead>
              <tbody className="divide-y divide-sand-100">
                {row.lots.map((l, i) => (
                  <tr key={i}>
                    <td className="tabular px-2 py-2">{l.expiry_date ?? <span className="text-slate-400">적지 않음</span>}</td>
                    <td className="px-2 py-2 text-slate-600">{l.lot_no}</td>
                    <td className="tabular px-2 py-2 text-slate-600">{l.tx_date}</td>
                    <td className="tabular px-2 py-2 text-right font-medium">{qtyUnit(l.left, item.unit)}</td>
                    <td className="px-2 py-2">
                      <ExpiryBadge level={expiryLevel(l.daysLeft, rights.rules.expiry_days)} lot={l} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="mt-2 text-xs leading-relaxed text-slate-500">{EXPIRY_NOTE}</p>
          {row.expired > 0 && (
            <Note tone="warn" className="mt-2">
              유효기간이 지난 것으로 보이는 수량이 {qtyUnit(row.expired, item.unit)} 있어요. 유효기간이 지난 의약품은 쓰거나 진열하지 않아요. 실제로 남아 있는지 확인하고, 버렸다면 '폐기'로 적어 주세요.
            </Note>
          )}
        </section>

        {item.controlled && (
          <section className="rounded-xl border border-violet-200 bg-violet-50/40 p-4">
            <h3 className="mb-1 text-sm font-semibold text-slate-900">마약류·향정 관리자 확인</h3>
            <p className="mb-3 text-xs leading-relaxed text-slate-600">{CONTROLLED_NOTE}</p>
            {myChecks.length > 0 ? (
              <ul className="mb-3 space-y-1 text-sm">
                {myChecks.map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center gap-x-2">
                    <span className="tabular text-slate-500">{stamp(c.checked_at)}</span>
                    <span className="font-medium text-slate-900">{c.checked_name ?? '알 수 없음'}</span>
                    <span>
                      센 수량 {qtyUnit(c.actual_qty, item.unit)} · 그때 장부 {qtyUnit(c.book_qty, item.unit)}
                    </span>
                    {Number(c.actual_qty) === Number(c.book_qty) ? <Badge tone="green">같음</Badge> : <Badge tone="red">다름</Badge>}
                    {c.note && <span className="text-slate-600">{c.note}</span>}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mb-3 text-sm text-slate-500">남긴 확인이 없어요.</p>
            )}
            {rights.admin ? (
              <>
                {error && (
                  <Note tone="error" className="mb-2">
                    {error}
                  </Note>
                )}
                <div className="flex flex-wrap items-end gap-2">
                  <Field label="다시 센 수량" className="w-36">
                    <QtyInput value={actual} onChange={setActual} unit={item.unit} />
                  </Field>
                  <Field label="메모" className="min-w-[180px] flex-1">
                    <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="금고 재고와 맞음" />
                  </Field>
                  <Button variant="primary" onClick={() => void saveCheck()} loading={check.isPending}>
                    확인 남기기
                  </Button>
                </div>
                <p className="mt-2 text-xs text-slate-500">확인은 재고를 바꾸지 않아요. 장부와 다르면 재고 실사로 맞춰 주세요.</p>
              </>
            ) : (
              <p className="text-xs text-slate-500">관리자 확인은 총괄실장 이상이 남겨요.</p>
            )}
          </section>
        )}

        <section>
          <h3 className="mb-2 text-sm font-semibold text-slate-900">최근 기록</h3>
          {txs.isLoading ? (
            <Loading />
          ) : (txs.data ?? []).length === 0 ? (
            <p className="text-sm text-slate-500">기록이 없어요.</p>
          ) : (
            <ul className="divide-y divide-sand-100 text-sm">
              {(txs.data ?? []).slice(0, 30).map((t) => (
                <li key={t.id} className={`flex flex-wrap items-center gap-x-2 gap-y-0.5 py-1.5 ${t.status === '취소' ? 'text-slate-400 line-through' : ''}`}>
                  <span className="tabular w-[5.5rem] text-slate-500">{t.tx_date}</span>
                  <Badge tone={KIND_TONE[t.kind]}>{t.kind}</Badge>
                  <span className={`tabular font-medium ${Number(t.delta) < 0 ? 'text-slate-900' : 'text-emerald-700'}`}>
                    {Number(t.delta) > 0 ? '+' : ''}
                    {qty(Number(t.delta))}
                  </span>
                  {t.expiry_date && <span className="text-xs text-slate-500">유효기간 {t.expiry_date}</span>}
                  {t.memo && <span className="text-xs text-slate-500">{t.memo}</span>}
                  <span className="ml-auto text-xs text-slate-400">{t.created_name}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-2 text-xs text-slate-500">
            모든 기록은 <Link to="/stock/tx" className="underline">입고·출고 기록</Link>에서 봐요.
          </p>
        </section>
      </div>
    </Modal>
  )
}
