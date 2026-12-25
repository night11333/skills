// 'now' 메뉴의 화면: 기록 목록, 새 기록 넣기, 기록 열어 고치기, 확인, 지우기. 캘린더에 올리는 메뉴면 '캘린더에 모두 올리기'도 있다.
import { CalendarArrowUp, Plus } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { GoogleOffNote } from '@/components/GoogleOffNote'
import { Button, Card, Checkbox, Empty, ErrorNote, Loading, PageHeader, Toolbar, useConfirm, useToast } from '@/components/ui'
import type { NowMenu } from '@/domain/config'
import { pushAllText, type Why } from '@/domain/google'
import { sortRecords, type RecordRow } from '@/domain/records'
import { LIST_LIMIT, useRecords, useUpdateRecord } from '@/lib/data'
import { RecordForm } from './RecordForm'
import { RecordItem } from './parts'
import { useCalendarSync } from './useCalendarSync'

export function RecordsPage({ menu }: { menu: NowMenu }) {
  const toast = useToast()
  const confirm = useConfirm()
  const records = useRecords(menu.key)
  const update = useUpdateRecord()
  const calendar = useCalendarSync(menu)
  const [onlyWaiting, setOnlyWaiting] = useState(false)
  /** 열려 있는 창: 고치는 기록, 새 기록('new'), 닫힘(null) */
  const [editing, setEditing] = useState<RecordRow | 'new' | null>(null)
  const [confirmingId, setConfirmingId] = useState<string | null>(null)
  const [pushingAll, setPushingAll] = useState(false)
  /** '모두 올리기'를 눌렀는데 구글이 연결되지 않았으면 그 까닭. 목록 위에 안내를 보인다. */
  const [calendarOff, setCalendarOff] = useState<Why | null>(null)
  const [params, setParams] = useSearchParams()
  const openId = params.get('open')

  const all = useMemo(() => sortRecords(menu, records.data ?? []), [menu, records.data])
  const waitingCount = all.filter((r) => !r.confirmed).length
  const shown = onlyWaiting ? all.filter((r) => !r.confirmed) : all

  // 대시보드에서 기록을 눌러 들어왔으면(?open=기록 id) 그 기록을 연다.
  useEffect(() => {
    if (!openId || !records.data) return
    const found = records.data.find((r) => r.id === openId)
    if (found) setEditing(found)
    else toast.err('기록을 찾지 못했어요. 이미 지운 기록일 수 있어요.')
    setParams({}, { replace: true })
  }, [openId, records.data, setParams, toast])

  async function confirmOne(record: RecordRow) {
    setConfirmingId(record.id)
    try {
      await update.mutateAsync({ id: record.id, patch: { confirmed: true } })
      toast.ok('확인했어요.')
      calendar.push(record.id)
    } catch (e) {
      toast.err(e instanceof Error ? e.message : String(e))
    } finally {
      setConfirmingId(null)
    }
  }

  async function pushAll() {
    const ok = await confirm({ title: '구글 캘린더에 모두 올릴까요?', message: `'${menu.label}' 메뉴에서 확인한 기록을 구글 캘린더에 종일 일정으로 올려요.\n이미 올린 기록은 새로 만들지 않고 고쳐요.`, ok: '올리기' })
    if (!ok) return
    setPushingAll(true)
    setCalendarOff(null)
    const result = await calendar.pushAll()
    setPushingAll(false)
    if (!result) return
    if (result.state === 'ok') toast.ok(pushAllText(result.data))
    else if (result.state === 'off') setCalendarOff(result.why)
    else toast.err(result.message)
  }

  return (
    <>
      <PageHeader
        title={menu.label}
        sub={records.data ? `기록 ${all.length}개` : undefined}
        actions={
          <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setEditing('new')}>
            새 기록 넣기
          </Button>
        }
      />
      <Toolbar>
        <Checkbox checked={onlyWaiting} onChange={setOnlyWaiting} label={`확인하지 않은 것만 보기${waitingCount > 0 ? ` (${waitingCount}개)` : ''}`} />
        {calendar.on && (
          <Button size="sm" className="ml-auto" loading={pushingAll} icon={<CalendarArrowUp className="h-4 w-4" />} onClick={() => void pushAll()}>
            캘린더에 모두 올리기
          </Button>
        )}
      </Toolbar>
      {calendarOff && <GoogleOffNote service="calendar" why={calendarOff} className="mb-3" />}
      <ErrorNote error={records.error} className="mb-3" />
      <Card>
        {records.isLoading ? (
          <Loading />
        ) : shown.length === 0 ? (
          <Empty>{onlyWaiting ? '확인을 기다리는 기록이 없어요.' : "아직 기록이 없어요. '새 기록 넣기'를 누르거나 Claude 에게 말로 시켜요."}</Empty>
        ) : (
          <ul className="divide-y divide-sand-100">
            {shown.map((record) => (
              <RecordItem
                key={record.id}
                menu={menu}
                record={record}
                confirming={confirmingId === record.id}
                onOpen={() => setEditing(record)}
                onConfirm={() => void confirmOne(record)}
              />
            ))}
          </ul>
        )}
      </Card>
      {(records.data?.length ?? 0) >= LIST_LIMIT && <p className="mt-2 text-xs text-slate-500">최근에 만든 {LIST_LIMIT.toLocaleString('ko-KR')}개만 보여요.</p>}
      {editing && <RecordForm key={editing === 'new' ? 'new' : editing.id} menu={menu} record={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </>
  )
}
