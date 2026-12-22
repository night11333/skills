// 마케팅 > 고객 후기(후기관리 스킬): 여러 플랫폼의 후기를 한곳에 모아 나누고, 확인할 후기를 놓치지 않게 확인한다.
// 후기는 붙여 넣거나 파일로 올린다. 직원 노트북의 수집기(review-collector 폴더)가 만든 CSV 파일도 같은 창으로 올린다.
// 프로그램은 후기 플랫폼에 접속하지 않고, 후기를 쓴 사람의 닉네임과 프로필을 저장하지 않는다.
// 후기마다 시술, 만족, 받은 날, 시간대를 낱말 규칙으로 뽑아 '뽑은 값' 칸에 보여 준다(src/domain/reviewExtract.ts).
// 뽑은 값은 저장하지 않고 화면을 열 때마다 지금 규칙과 병원 설정의 시술 목록으로 다시 뽑는다. 그래서 규칙을 고치면 바로 반영된다.
import { RefreshCw, Search, Upload } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { Badge, Button, Card, CardHeader, Checkbox, Empty, ErrorNote, Field, Input, Loading, Modal, Note, PageHeader, RangePicker, Select, Stat, Tabs, Textarea, useConfirm, useToast, type Tone } from '@/components/ui'
import { parseDelimited } from '@/domain/attendanceImport'
import { addDays } from '@/domain/dates'
import { classifyReview, extractReview, summarizeExtracts, whyLine, type Extracted, type TreatmentRule } from '@/domain/reviewExtract'
import {
  parseReviewTable,
  platformRows,
  REVIEW_NOTICE,
  REVIEW_PLATFORMS,
  REVIEW_SENTIMENTS,
  REVIEW_TOPICS,
  reviewNeedsCheck,
  reviewStats,
  topicRows,
  type ReviewPlatform,
  type ReviewSentiment,
  type ReviewTopic,
} from '@/domain/reviews'
import { DEFAULT_REVIEW_SETTINGS } from '@/domain/reviewSettings'
import { dateKo, pct } from '@/lib/format'
import { readTableFile } from '@/lib/readTable'
import { useCanUseReviews, useReviewCheck, useReviewClassify, useReviewImport, useReviewReclassify, useReviews, useReviewSetStatus, useReviewSettings, type ReviewRow } from '@/lib/reviews'
import { explain } from '@/lib/supabase'
import { useToday } from '@/lib/today'

const SENTIMENT_TONE: Record<ReviewSentiment, Tone> = { 칭찬: 'green', 보통: 'neutral', 불만: 'red', '문의·요청': 'blue' }
const stars = (v: number | null) => (v === null ? '별점 없음' : `★ ${v}`)
const n = (v: number) => Math.round(v).toLocaleString('ko-KR')
const TH = 'px-2 py-2 font-medium whitespace-nowrap'
const TD = 'tabular px-2 py-2 text-right whitespace-nowrap'

type Tab = 'list' | 'summary' | 'extract'
type Item = { r: ReviewRow; x: Extracted }

export default function ReviewsPage() {
  const today = useToday()
  const can = useCanUseReviews()
  const settings = useReviewSettings()
  const rules = settings.data ?? DEFAULT_REVIEW_SETTINGS
  const [from, setFrom] = useState(addDays(today, -89))
  const [to, setTo] = useState(today)
  const [tab, setTab] = useState<Tab>('list')
  const [importing, setImporting] = useState(false)
  const [editing, setEditing] = useState<ReviewRow | null>(null)

  const [platform, setPlatform] = useState('')
  const [sentiment, setSentiment] = useState('')
  const [onlyCheck, setOnlyCheck] = useState(false)
  const [onlyNoTreatment, setOnlyNoTreatment] = useState(false)
  const [showOut, setShowOut] = useState(false)
  const [word, setWord] = useState('')

  const reviews = useReviews(from, to, can)
  const items = useMemo<Item[]>(() => (reviews.data ?? []).map((r) => ({ r, x: extractReview(r, rules.treatments) })), [reviews.data, rules.treatments])
  const live = useMemo(() => items.filter((i) => i.r.status === '정상'), [items])
  const stats = useMemo(() => reviewStats(live.map((i) => i.r), rules.alert_rating), [live, rules.alert_rating])
  const need = (r: ReviewRow) => r.status === '정상' && reviewNeedsCheck(r, rules.alert_rating)
  const shown = useMemo(() => {
    const w = word.trim()
    // 확인할 후기를 먼저 두고, 그 안에서는 최근 것부터 둔다.
    return items
      .filter(
        ({ r, x }) =>
          (showOut || r.status === '정상') &&
          (!platform || r.platform === platform) &&
          (!sentiment || r.sentiment === sentiment) &&
          (!onlyCheck || reviewNeedsCheck(r, rules.alert_rating)) &&
          (!onlyNoTreatment || !x.treatment) &&
          (!w || r.content.includes(w) || (r.treatment ?? '').includes(w)),
      )
      .sort((a, b) => Number(need(b.r)) - Number(need(a.r)))
    // need는 rules.alert_rating만 쓴다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, showOut, platform, sentiment, onlyCheck, onlyNoTreatment, word, rules.alert_rating])

  if (!can) {
    return (
      <>
        <PageHeader title="고객 후기" />
        <Note>이 화면은 실장·팀장 이상과, 계정에 '마케팅' 표시가 있는 직원이 봐요. 필요하면 총괄실장에게 물어봐 주세요.</Note>
      </>
    )
  }

  const alertText = rules.alert_rating > 0 ? `별점 ${rules.alert_rating}점 이하이거나 불만인데 아직 확인하지 않았어요` : '불만인데 아직 확인하지 않았어요'

  return (
    <>
      <PageHeader
        title="고객 후기"
        sub="여러 곳에 남은 우리 병원 후기를 한곳에 모아 나눠요. 확인할 후기는 확인할 때까지 위에 남아요."
        actions={
          <>
            <RangePicker
              from={from}
              to={to}
              onChange={(a, b) => {
                setFrom(a)
                setTo(b)
              }}
            />
            <Button variant="primary" icon={<Upload className="h-4 w-4" />} onClick={() => setImporting(true)}>
              후기 넣기
            </Button>
          </>
        }
      />
      <Note tone="warn" className="mb-4">
        {REVIEW_NOTICE}
      </Note>
      <ErrorNote error={reviews.error ? explain(reviews.error) : null} />

      {reviews.isLoading ? (
        <Loading />
      ) : (
        <>
          <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="후기" value={`${n(stats.count)}건`} sub={`${dateKo(from)}부터 ${dateKo(to)}까지`} />
            <Stat label="평균 별점" value={stats.averageRating === null ? '-' : `${stats.averageRating}점`} sub="별점이 있는 후기만 셌어요" />
            <Stat label="칭찬 · 불만" value={`${n(stats.praise)} · ${n(stats.complaint)}`} tone={stats.complaint > 0 ? 'warn' : 'neutral'} sub={`문의·요청 ${n(stats.ask)}건`} />
            <Stat
              label="확인할 후기"
              value={`${n(stats.needsCheck)}건`}
              tone={stats.needsCheck > 0 ? 'bad' : 'neutral'}
              sub={alertText}
              onClick={() => {
                setTab('list')
                setOnlyCheck(true)
              }}
            />
          </div>

          <Tabs
            className="mb-3"
            value={tab}
            onChange={setTab}
            items={[
              { value: 'list', label: '후기 목록', count: stats.needsCheck },
              { value: 'summary', label: '모아 보기' },
              { value: 'extract', label: '뽑은 값 모아 보기' },
            ]}
          />

          {tab === 'list' ? (
            <Card>
              <div className="flex flex-wrap items-center gap-2 border-b border-sand-100 px-4 py-3">
                <Select value={platform} onChange={(e) => setPlatform(e.target.value)} className="w-40!" aria-label="플랫폼">
                  <option value="">모든 플랫폼</option>
                  {rules.platforms.map((p) => (
                    <option key={p}>{p}</option>
                  ))}
                </Select>
                <Select value={sentiment} onChange={(e) => setSentiment(e.target.value)} className="w-32!" aria-label="분류">
                  <option value="">모든 분류</option>
                  {REVIEW_SENTIMENTS.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </Select>
                <div className="relative">
                  <Search className="pointer-events-none absolute top-2.5 left-2.5 h-4 w-4 text-slate-400" />
                  <Input value={word} onChange={(e) => setWord(e.target.value)} placeholder="본문이나 시술에 든 말" className="w-56! pl-8" />
                </div>
                <Checkbox checked={onlyCheck} onChange={setOnlyCheck} label="확인할 것만" />
                <Checkbox checked={onlyNoTreatment} onChange={setOnlyNoTreatment} label="시술 모름만" />
                <Checkbox checked={showOut} onChange={setShowOut} label="뺀 후기도 보기" />
                <span className="ml-auto flex items-center gap-2 text-sm text-slate-500">
                  {n(shown.length)}건
                  <ReclassifyButton list={live.map((i) => i.r)} />
                </span>
              </div>
              {shown.length === 0 ? (
                <Empty>{items.length === 0 ? "이 기간에 넣은 후기가 없어요. '후기 넣기'로 붙여 넣거나 파일을 올려요." : '고른 조건에 맞는 후기가 없어요.'}</Empty>
              ) : (
                <ul className="divide-y divide-sand-100">
                  {shown.map(({ r, x }) => (
                    <ReviewItem key={r.id} r={r} x={x} need={need(r)} onEdit={() => setEditing(r)} />
                  ))}
                </ul>
              )}
            </Card>
          ) : tab === 'summary' ? (
            <Summary list={live.map((i) => i.r)} alertRating={rules.alert_rating} />
          ) : (
            <ExtractSummary list={live} treatments={rules.treatments} />
          )}
        </>
      )}

      {importing && <ImportModal platforms={rules.platforms} onClose={() => setImporting(false)} />}
      {editing && <EditModal r={editing} onClose={() => setEditing(null)} />}
    </>
  )
}

// ---------- 규칙으로 다시 나누기 ----------

/** 낱말 규칙을 고친 뒤, 사람이 고치지 않은 후기를 지금 규칙으로 다시 나눈다. */
function ReclassifyButton({ list }: { list: readonly ReviewRow[] }) {
  const confirm = useConfirm()
  const toast = useToast()
  const run = useReviewReclassify()
  // 사람이 고치지 않은 후기 가운데, 지금 규칙으로 나누면 분류나 주제가 바뀌는 후기
  const rows = list.flatMap((r) => {
    if (r.class_by !== '규칙') return []
    const v = classifyReview(r.content, r.rating)
    const same = v.sentiment === r.sentiment && v.topics.length === r.topics.length && v.topics.every((t) => r.topics.includes(t))
    return same ? [] : [{ id: r.id, ...v }]
  })

  async function onRun() {
    if (rows.length === 0) return toast.ok('지금 규칙으로 다시 나눠도 바뀌는 후기가 없어요.')
    if (
      !(await confirm({
        title: `후기 ${rows.length}건을 다시 나눌까요?`,
        message: '낱말 규칙으로 나눈 후기 가운데 지금 규칙으로 나누면 분류나 주제가 바뀌는 후기예요. 사람이 고친 후기는 그대로 둬요.',
        ok: '다시 나누기',
      }))
    )
      return
    try {
      let changed = 0
      for (let i = 0; i < rows.length; i += 1000) changed += (await run.mutateAsync(rows.slice(i, i + 1000))).changed
      toast.ok(`${changed}건을 다시 나눴어요.`)
    } catch (e) {
      toast.err(explain(e))
    }
  }

  return (
    <Button size="sm" icon={<RefreshCw className="h-3.5 w-3.5" />} onClick={() => void onRun()} loading={run.isPending}>
      규칙으로 다시 나누기{rows.length > 0 ? `(${rows.length})` : ''}
    </Button>
  )
}

// ---------- 후기 한 줄 ----------

function ReviewItem({ r, x, need, onEdit }: { r: ReviewRow; x: Extracted; need: boolean; onEdit: () => void }) {
  const confirm = useConfirm()
  const toast = useToast()
  const setStatus = useReviewSetStatus()
  const [open, setOpen] = useState(false)
  const long = r.content.length > 160

  async function toggleOut() {
    const out = r.status === '정상'
    if (
      out &&
      !(await confirm({
        title: '이 후기를 뺄까요?',
        message: '광고 글이나 같은 후기가 두 번 들어간 것처럼 셀 필요가 없는 후기를 빼요. 뺀 후기는 숫자에 세지 않아요. 지우지는 않아서 다시 되살릴 수 있어요.',
        ok: '빼기',
      }))
    )
      return
    try {
      await setStatus.mutateAsync({ id: r.id, status: out ? '뺌' : '정상' })
      toast.ok(out ? '후기를 뺐어요.' : '후기를 되살렸어요.')
    } catch (e) {
      toast.err(explain(e))
    }
  }

  return (
    <li className={`px-4 py-3 ${r.status === '뺌' ? 'opacity-60' : need ? 'bg-red-50/40' : ''}`}>
      <div className="flex flex-wrap items-center gap-1.5 text-sm">
        <span className="tabular font-medium text-slate-900">
          {dateKo(r.written_on)}
          {r.written_time ? ` ${r.written_time}` : ''}
        </span>
        <Badge>{r.platform}</Badge>
        <span className="tabular text-amber-700">{stars(r.rating)}</span>
        <Badge tone={SENTIMENT_TONE[r.sentiment]}>{r.sentiment}</Badge>
        {r.topics.map((t) => (
          <Badge key={t} tone="sand">
            {t}
          </Badge>
        ))}
        {r.treatment && <span className="text-slate-500">시술 칸: {r.treatment}</span>}
        {r.treated_on && <span className="tabular text-slate-500">시술일: {dateKo(r.treated_on)}</span>}
        {r.status === '뺌' && <Badge tone="amber">뺌</Badge>}
        {need && <Badge tone="red">확인할 후기</Badge>}
      </div>
      <p className={`mt-1.5 text-sm leading-relaxed whitespace-pre-wrap text-slate-800 ${long && !open ? 'line-clamp-3' : ''}`}>{r.content}</p>
      {long && (
        <button type="button" className="mt-0.5 text-xs text-brand-800 underline" onClick={() => setOpen(!open)}>
          {open ? '접기' : '모두 보기'}
        </button>
      )}
      <ExtractLine x={x} />
      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
        <span>{r.replied ? '병원 답글 있음' : '병원 답글 없음'}</span>
        <span>나눈 사람: {r.class_by === '규칙' ? '낱말 규칙' : r.class_by}</span>
        <span>넣은 방법: {r.via === '플레이라이트' ? '수집기 파일' : r.via}</span>
        {r.checked_at ? <span className="text-emerald-700">확인함({r.checked_name ?? '이름 없음'})</span> : null}
        {r.handle_memo && <span className="text-slate-700">메모: {r.handle_memo}</span>}
        {r.source_url && (
          <a href={r.source_url} target="_blank" rel="noreferrer noopener" className="text-brand-800 underline">
            원문 열기
          </a>
        )}
        <span className="ml-auto flex flex-wrap gap-1.5">
          {r.status === '정상' && (
            <Button size="sm" onClick={onEdit}>
              확인·분류 고치기
            </Button>
          )}
          <Button size="sm" variant="ghost" onClick={() => void toggleOut()} loading={setStatus.isPending}>
            {r.status === '정상' ? '빼기' : '되살리기'}
          </Button>
        </span>
      </div>
    </li>
  )
}

/** '뽑은 값' 칸: 시술, 만족, 받은 날, 시간대. 마우스를 올리면 근거가 보인다. */
function ExtractLine({ x }: { x: Extracted }) {
  const cell = (label: string, value: string | null, why: string | null) => (
    <span title={`${label} 근거: ${why ?? '찾은 말이 없어요'}`} className={`cursor-help rounded-md px-1.5 py-0.5 ${value ? 'bg-brand-50 text-brand-900' : 'bg-sand-100 text-slate-400'}`}>
      {label} {value ?? '모름'}
    </span>
  )
  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs" title={`근거: ${whyLine(x)}`}>
      <span className="font-medium text-slate-600">뽑은 값</span>
      {cell('시술', x.treatment, x.why.treatment)}
      {cell('만족', x.satisfaction, x.why.satisfaction)}
      {cell('받은 날', x.received ? dateKo(x.received) : null, x.why.received)}
      {cell('시간대', x.band ? `${x.band}${x.saturday ? ', 토요일' : ''}` : x.saturday ? '토요일' : null, x.why.band.join(', ') || null)}
      {x.why.note && <span className="text-amber-700">{x.why.note}</span>}
    </div>
  )
}

// ---------- 모아 보기 ----------

function Summary({ list, alertRating }: { list: readonly ReviewRow[]; alertRating: number }) {
  const platforms = platformRows(list, alertRating)
  const topics = topicRows(list)
  if (list.length === 0) return <Empty>이 기간에 셀 후기가 없어요.</Empty>
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader title="주제마다" sub="불만에서 많이 나온 주제부터 적었어요. 한 후기에 주제가 여럿이면 주제마다 하나씩 세요." />
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-sand-200 text-xs text-slate-500">
              <th className={`${TH} text-left`}>주제</th>
              <th className={`${TH} text-right`}>불만</th>
              <th className={`${TH} text-right`}>칭찬</th>
              <th className={`${TH} text-right`}>모두</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-sand-100">
            {topics.map((t) => (
              <tr key={t.topic}>
                <td className="px-2 py-2">{t.topic}</td>
                <td className={`${TD} ${t.complaint > 0 ? 'text-red-600' : ''}`}>{n(t.complaint)}</td>
                <td className={TD}>{n(t.praise)}</td>
                <td className={TD}>{n(t.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {topics.length === 0 && <Empty>주제를 찾은 후기가 없어요.</Empty>}
      </Card>
      <Card>
        <CardHeader title="플랫폼마다" />
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-sand-200 text-xs text-slate-500">
              {['플랫폼', '후기', '평균 별점', '칭찬', '불만', '확인할 것'].map((h, i) => (
                <th key={h} className={`${TH} ${i === 0 ? 'text-left' : 'text-right'}`}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-sand-100">
            {platforms.map((p) => (
              <tr key={p.platform}>
                <td className="px-2 py-2 whitespace-nowrap">{p.platform}</td>
                <td className={TD}>{n(p.count)}</td>
                <td className={TD}>{p.averageRating ?? '-'}</td>
                <td className={TD}>{n(p.praise)}</td>
                <td className={`${TD} ${p.complaint > 0 ? 'text-red-600' : ''}`}>{n(p.complaint)}</td>
                <td className={TD}>{n(p.needsCheck)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  )
}

// ---------- 뽑은 값 모아 보기 ----------

function ExtractSummary({ list, treatments }: { list: readonly Item[]; treatments: readonly TreatmentRule[] }) {
  const s = useMemo(() => summarizeExtracts(list.map(({ r, x }) => ({ input: r, x })), treatments), [list, treatments])
  if (list.length === 0) return <Empty>이 기간에 셀 후기가 없어요.</Empty>
  const noTreatment = s.byTreatment.find((r) => r.treatment === null)?.count ?? 0
  return (
    <div className="space-y-4">
      <Note>뽑은 값은 낱말 규칙으로 짐작한 값이에요. 후기 목록의 '뽑은 값' 칸에 마우스를 올리면 근거가 보여요. 시술 목록은 [설정 &gt; 병원 설정 &gt; 고객 후기]에서 고쳐요.</Note>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="후기" value={`${n(s.count)}건`} />
        <Stat label="만족 비율" value={s.satisfiedRate === null ? '-' : pct(s.satisfiedRate, 0)} sub={`만족 ${s.bySatisfaction.만족} · 보통 ${s.bySatisfaction.보통} · 불만 ${s.bySatisfaction.불만} · 문의 ${s.bySatisfaction.문의}`} />
        <Stat label="평균 별점" value={s.averageRating === null ? '-' : `${s.averageRating}점`} sub="별점이 있는 후기만 셌어요" />
        <Stat label="시술 모름" value={`${n(noTreatment)}건`} tone={noTreatment > 0 ? 'warn' : 'neutral'} sub="시술 목록에 더하면 줄어요" />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="시술마다" sub="시술 목록 차례로 적었어요. 모름은 시술을 찾지 못한 후기예요." />
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-sand-200 text-xs text-slate-500">
                {['시술', '후기', '만족', '보통', '불만', '문의', '만족 비율', '평균 별점'].map((h, i) => (
                  <th key={h} className={`${TH} ${i === 0 ? 'text-left' : 'text-right'}`}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-sand-100">
              {s.byTreatment.map((t) => (
                <tr key={t.treatment ?? '모름'}>
                  <td className={`px-2 py-2 whitespace-nowrap ${t.treatment ? '' : 'text-slate-400'}`}>{t.treatment ?? '모름'}</td>
                  <td className={TD}>{n(t.count)}</td>
                  <td className={TD}>{n(t.만족)}</td>
                  <td className={TD}>{n(t.보통)}</td>
                  <td className={`${TD} ${t.불만 > 0 ? 'text-red-600' : ''}`}>{n(t.불만)}</td>
                  <td className={TD}>{n(t.문의)}</td>
                  <td className={TD}>{pct(t.만족 / t.count, 0)}</td>
                  <td className={TD}>{t.averageRating ?? '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
        <div className="space-y-4">
          <Card>
            <CardHeader title="시간대마다" sub="본문에 나온 말로 짐작했어요. 토요일은 시간대와 따로 세요." />
            <table className="w-full text-sm">
              <tbody className="divide-y divide-sand-100">
                {s.byBand.map((b) => (
                  <tr key={b.band}>
                    <td className="px-2 py-2">{b.band}</td>
                    <td className={TD}>{n(b.count)}건</td>
                  </tr>
                ))}
                <tr>
                  <td className="px-2 py-2 text-slate-400">모름</td>
                  <td className={TD}>{n(s.unknownBand)}건</td>
                </tr>
                <tr>
                  <td className="px-2 py-2">토요일 표시</td>
                  <td className={TD}>{n(s.saturday)}건</td>
                </tr>
              </tbody>
            </table>
          </Card>
          <Card>
            <CardHeader title="받은 날의 요일마다" sub={`받은 날을 아는 후기 ${n(s.byDay.reduce((a, d) => a + d.count, 0))}건으로 셌어요.`} />
            <div className="grid grid-cols-7 gap-1 p-4 text-center text-sm">
              {s.byWeekday.map((d) => (
                <div key={d.day} className="rounded-lg bg-sand-50 py-2">
                  <div className="text-xs text-slate-500">{d.day}</div>
                  <div className="tabular font-semibold text-slate-900">{d.count}</div>
                </div>
              ))}
            </div>
          </Card>
          {s.unknownTreatments.length > 0 && (
            <Card>
              <CardHeader title="시술 목록에 없는 시술 칸 값" sub="후기의 시술 칸에 있지만 시술 목록에 없는 이름이에요. 시술 목록에 더하거나 다른 이름으로 적으면 '모름'이 줄어요." />
              <ul className="divide-y divide-sand-100 text-sm">
                {s.unknownTreatments.slice(0, 20).map((t) => (
                  <li key={t.name} className="flex justify-between px-4 py-2">
                    <span>{t.name}</span>
                    <span className="tabular text-slate-500">{t.count}건</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      </div>
    </div>
  )
}

// ---------- 후기 넣기 ----------

function ImportModal({ platforms, onClose }: { platforms: readonly ReviewPlatform[]; onClose: () => void }) {
  const today = useToday()
  const toast = useToast()
  const save = useReviewImport()
  const input = useRef<HTMLInputElement>(null)
  const [how, setHow] = useState<'paste' | 'file'>('paste')
  const [platform, setPlatform] = useState<ReviewPlatform | ''>('')
  const [text, setText] = useState('')
  const [table, setTable] = useState<string[][] | null>(null)
  const [fileName, setFileName] = useState('')
  const [collector, setCollector] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const source = how === 'paste' ? (text.trim() ? parseDelimited(text) : null) : table
  const parsed = useMemo(() => (source ? parseReviewTable(source, { platform: platform || null, today, platforms }) : null), [source, platform, today, platforms])

  async function onFile(file: File | undefined) {
    if (!file) return
    setError(null)
    setTable(null)
    setFileName(file.name)
    setCollector(/^reviews-/i.test(file.name))
    try {
      setTable(await readTableFile(file))
    } catch (e) {
      setError(explain(e))
    }
  }

  async function onSend() {
    if (!parsed || parsed.rows.length === 0) return
    setError(null)
    try {
      const res = await save.mutateAsync({ rows: parsed.rows, via: how === 'paste' ? '붙여 넣기' : collector ? '플레이라이트' : '파일' })
      const skipped = res.skipped > 0 ? ` 이미 있던 후기 ${res.skipped}건은 건너뛰었어요.` : ''
      toast.ok(`${res.added}건을 넣었어요.${skipped}`)
      onClose()
    } catch (e) {
      setError(explain(e))
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="후기 넣기"
      sub="엑셀에서 복사해 붙여 넣거나, 파일(.xlsx, .csv)을 올려요. 한 번에 500건까지 넣어요."
      size="lg"
      footer={
        <>
          <Button onClick={onClose}>닫기</Button>
          <Button variant="primary" onClick={() => void onSend()} loading={save.isPending} disabled={!parsed || parsed.rows.length === 0}>
            {parsed ? `${parsed.rows.length}건 넣기` : '넣기'}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Note>
          첫 줄은 열 이름이에요. 읽는 열은 플랫폼, 작성일, 작성 시각, 별점, 시술, 시술일, 후기 내용, 병원 답글, 원문 주소예요. 닉네임, 작성자, 아이디, 프로필 같은 열은 읽지 않고 버려요. 본문의 전화번호와 주민등록번호는 가려서 넣어요.
        </Note>
        <Tabs
          value={how}
          onChange={(v) => {
            setHow(v)
            setError(null)
          }}
          items={[
            { value: 'paste', label: '붙여 넣기' },
            { value: 'file', label: '파일 올리기' },
          ]}
        />
        <Field label="어느 플랫폼의 후기인가요" help="표에 '플랫폼' 열이 있으면 그 열을 따르고, 없으면 여기서 고른 플랫폼으로 넣어요.">
          <Select value={platform} onChange={(e) => setPlatform(e.target.value as ReviewPlatform | '')}>
            <option value="">표의 플랫폼 열을 따라요</option>
            {REVIEW_PLATFORMS.filter((p) => platforms.includes(p)).map((p) => (
              <option key={p}>{p}</option>
            ))}
          </Select>
        </Field>
        {how === 'paste' ? (
          <Field label="붙여 넣을 표" help="엑셀에서 열 이름이 있는 첫 줄부터 골라 복사한 뒤 붙여 넣어요.">
            <Textarea rows={7} value={text} onChange={(e) => setText(e.target.value)} placeholder={'작성일\t별점\t시술\t후기 내용\n2026-12-14\t5\t보톡스\t설명을 자세히 해 주셔서 좋았어요.'} />
          </Field>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <input ref={input} type="file" accept=".xlsx,.csv" className="hidden" onChange={(e) => void onFile(e.target.files?.[0])} />
              <Button icon={<Upload className="h-4 w-4" />} onClick={() => input.current?.click()}>
                파일 고르기(.xlsx, .csv)
              </Button>
              {fileName && <span className="text-sm text-slate-600">{fileName}</span>}
            </div>
            <Checkbox checked={collector} onChange={setCollector} label="수집기(review-collector)가 만든 파일이에요" />
          </>
        )}
        {error && <Note tone="error">{error}</Note>}
        {parsed && (
          <>
            <div className="text-sm text-slate-700">
              넣을 후기 <b>{parsed.rows.length}</b>건, 넣지 않는 줄 <b>{parsed.problems.length}</b>줄
              {parsed.duplicates > 0 && <> · 표 안에서 되풀이된 줄 {parsed.duplicates}줄</>}
              {parsed.dropped.length > 0 && <> · 읽지 않고 버린 열: {parsed.dropped.join(', ')}</>}
            </div>
            {parsed.problems.length > 0 && (
              <div className="max-h-32 overflow-y-auto rounded-xl bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-900">
                {parsed.problems.slice(0, 50).map((p, i) => (
                  <div key={i}>
                    {p.line}째 줄: {p.why}
                  </div>
                ))}
                {parsed.problems.length > 50 && <div>그 밖에 {parsed.problems.length - 50}줄이 더 있어요.</div>}
              </div>
            )}
            {parsed.rows.length > 0 && (
              <div className="max-h-64 overflow-auto rounded-xl border border-sand-200">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-sand-200 text-slate-500">
                      {['작성일', '플랫폼', '별점', '분류', '주제', '후기 내용'].map((h) => (
                        <th key={h} className="px-2 py-1.5 text-left font-medium whitespace-nowrap">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-sand-100">
                    {parsed.rows.map((r, i) => (
                      <tr key={i} className="align-top">
                        <td className="tabular px-2 py-1 whitespace-nowrap">
                          {r.written_on}
                          {r.written_time ? ` ${r.written_time}` : ''}
                        </td>
                        <td className="px-2 py-1 whitespace-nowrap">{r.platform}</td>
                        <td className="tabular px-2 py-1">{r.rating ?? '-'}</td>
                        <td className="px-2 py-1 whitespace-nowrap">{r.sentiment}</td>
                        <td className="px-2 py-1">{r.topics.join(', ')}</td>
                        <td className="px-2 py-1">{r.content.length > 80 ? `${r.content.slice(0, 80)}…` : r.content}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="text-xs text-slate-500">분류와 주제는 낱말 규칙으로 붙였어요. 넣은 뒤에 목록에서 고칠 수 있어요. 이미 넣은 후기(같은 원문 주소, 또는 같은 작성일과 본문)는 건너뛰어요.</p>
          </>
        )}
      </div>
    </Modal>
  )
}

// ---------- 확인과 분류 고치기 ----------

function EditModal({ r, onClose }: { r: ReviewRow; onClose: () => void }) {
  const toast = useToast()
  const classify = useReviewClassify()
  const check = useReviewCheck()
  const [sentiment, setSentiment] = useState<ReviewSentiment>(r.sentiment)
  const [topics, setTopics] = useState<ReviewTopic[]>(r.topics)
  const [checked, setChecked] = useState(Boolean(r.checked_at))
  const [memo, setMemo] = useState(r.handle_memo ?? '')
  const [error, setError] = useState<string | null>(null)

  const classChanged = sentiment !== r.sentiment || topics.length !== r.topics.length || topics.some((t) => !r.topics.includes(t))

  async function onSave() {
    setError(null)
    try {
      if (classChanged) await classify.mutateAsync({ id: r.id, sentiment, topics })
      if (checked !== Boolean(r.checked_at) || memo.trim() !== (r.handle_memo ?? '')) await check.mutateAsync({ id: r.id, checked, memo: memo.trim() })
      toast.ok('저장했어요.')
      onClose()
    } catch (e) {
      setError(explain(e))
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="후기 확인하기"
      sub={`${dateKo(r.written_on)} · ${r.platform} · ${stars(r.rating)}`}
      footer={
        <>
          <Button onClick={onClose}>닫기</Button>
          <Button variant="primary" onClick={() => void onSave()} loading={classify.isPending || check.isPending}>
            저장
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="rounded-xl bg-sand-50 px-3 py-2 text-sm leading-relaxed whitespace-pre-wrap text-slate-800">{r.content}</p>
        <Field label="분류" help="고친 분류는 '사람이 고침'으로 남고, [규칙으로 다시 나누기]가 바꾸지 않아요.">
          <Select value={sentiment} onChange={(e) => setSentiment(e.target.value as ReviewSentiment)}>
            {REVIEW_SENTIMENTS.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </Select>
        </Field>
        <Field label="주제" help="후기에 나온 것을 모두 골라요.">
          <div className="flex flex-wrap gap-x-4 gap-y-1.5">
            {REVIEW_TOPICS.map((t) => (
              <Checkbox key={t} checked={topics.includes(t)} onChange={(v) => setTopics(v ? [...topics, t] : topics.filter((x) => x !== t))} label={t} />
            ))}
          </div>
        </Field>
        <Field label="한 일 메모" help="예) 대기 시간 불만이라 접수 순서를 회의에서 다시 보기로 함. 300자까지 적을 수 있어요. 고객 이름과 연락처는 적지 않아요.">
          <Textarea rows={3} maxLength={300} value={memo} onChange={(e) => setMemo(e.target.value)} />
        </Field>
        <Checkbox checked={checked} onChange={setChecked} label="이 후기를 확인했어요" />
        <p className="text-xs text-slate-500">후기에 답글을 다는 일은 플랫폼에서 직접 해요. 프로그램은 답글을 쓰거나 올리지 않아요.</p>
        {error && <Note tone="error">{error}</Note>}
      </div>
    </Modal>
  )
}
