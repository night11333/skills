// 알림 모아 보기. 여러 메뉴에서 '내가 처리할 일'과 '나에게 온 소식'을 한 줄씩 모은다.
// ③에서는 휴가 신청·승인과 출퇴근 수정 요청·정정을 모은다. 뒤 단계는 같은 꼴(AlertItem)의 줄을 더하면 된다.
// 알림을 따로 저장하지 않는다. 이미 있는 표에서 지금 상태를 읽어 그때그때 만든다.
import { addDays } from './dates'

export interface AlertItem {
  /** 겹치지 않는 이름(종류 + 줄 번호) */
  id: string
  /** todo: 내가 처리할 일 / news: 나에게 온 소식 */
  group: 'todo' | 'news'
  /** 어느 메뉴의 알림인지: 휴가, 출퇴근 */
  kind: string
  tone: 'warn' | 'info' | 'ok' | 'error'
  title: string
  detail: string
  /** 누르면 가는 화면 */
  link: string
  /** 알림이 생긴 때(정렬과 '새 소식' 판정에 쓴다) */
  at: string
}

interface LeaveAlertRow {
  id: string
  employee_id: string
  leave_type: string
  start_date: string
  end_date: string
  days: number
  status: string
  decided_at: string | null
  decided_name: string | null
  decide_note: string | null
  proposed_start: string | null
  proposed_end: string | null
  created_at: string
  updated_at?: string | null
  employee: { name: string } | null
}

/**
 * 승인하는 사람이 취소한 휴가인가.
 * 승인하는 사람이 취소하면 DB가 처리한 때와 고친 때를 같은 값으로 적는다. 신청한 사람이 스스로 취소하면 고친 때만 바뀐다.
 */
function canceledByApprover(r: LeaveAlertRow): boolean {
  if (!r.decided_at || !r.updated_at) return false
  return Math.abs(Date.parse(r.updated_at) - Date.parse(r.decided_at)) < 1000
}

interface RequestAlertRow {
  id: string
  employee_id: string
  work_date: string
  status: string
  decided_at: string | null
  decided_name: string | null
  decide_note: string | null
  created_at: string
  employee: { name: string } | null
}

interface CorrectionAlertRow {
  id: string
  employee_id: string
  work_date: string
  kind: string
  reason: string
  request_id: string | null
  actor_name: string | null
  created_at: string
}

const span = (a: string, b: string) => (a === b ? a : `${a} ~ ${b}`)
const who = (name?: string | null) => name || '이름 없음'

/**
 * 휴가 알림.
 * - 내가 승인할 수 있는 신청(decidable에 든 직원의 '신청')은 처리할 일. 휴가가 이틀 안에 시작하면 눈에 띄게 한다.
 * - 내 신청에 다른 날을 제안받았으면 처리할 일(받아들이거나 거절한다).
 * - 내 신청이 승인·반려됐거나, 승인된 내 휴가를 승인하는 사람이 취소했으면 소식(since 뒤에 처리된 것만).
 *   내가 스스로 취소한 휴가는 소식에 올리지 않는다.
 */
export function leaveAlerts(rows: LeaveAlertRow[], myEmployeeId: string | null, decidable: Set<string>, today: string, since: string): AlertItem[] {
  const out: AlertItem[] = []
  for (const r of rows) {
    const mine = myEmployeeId !== null && r.employee_id === myEmployeeId
    const label = `${r.leave_type} ${span(r.start_date, r.end_date)} · ${r.days}일`
    if (r.status === '신청' && !mine && decidable.has(r.employee_id)) {
      const soon = r.start_date <= addDays(today, 2)
      out.push({ id: `leave-todo-${r.id}`, group: 'todo', kind: '휴가', tone: soon ? 'warn' : 'info', title: `${who(r.employee?.name)}님이 휴가를 신청했어요`, detail: label, link: '/hr/leave?tab=requests', at: r.created_at })
    } else if (r.status === '변경제안' && mine) {
      out.push({
        id: `leave-move-${r.id}`,
        group: 'todo',
        kind: '휴가',
        tone: 'warn',
        title: '휴가를 다른 날로 바꾸자는 제안이 왔어요',
        detail: `${label} → ${span(r.proposed_start ?? '', r.proposed_end ?? '')}${r.decide_note ? ` · ${r.decide_note}` : ''}`,
        link: '/hr/leave',
        at: r.decided_at ?? r.created_at,
      })
    } else if (mine && r.decided_at && r.decided_at >= since && (r.status === '승인' || r.status === '반려' || (r.status === '취소' && canceledByApprover(r)))) {
      const title = r.status === '승인' ? '휴가가 승인됐어요' : r.status === '반려' ? '휴가가 반려됐어요' : '승인된 휴가가 취소됐어요'
      out.push({
        id: `leave-news-${r.id}-${r.status}`,
        group: 'news',
        kind: '휴가',
        tone: r.status === '승인' ? 'ok' : 'error',
        title,
        detail: `${label}${r.decide_note ? ` · ${r.decide_note}` : ''}${r.decided_name ? ` · ${r.decided_name}` : ''}`,
        link: '/hr/leave',
        at: r.decided_at,
      })
    }
  }
  return out
}

/**
 * 출퇴근 알림.
 * - 내가 고칠 수 있는 직원(fixable)의 수정 요청은 처리할 일.
 * - 내 수정 요청이 승인·반려됐으면 소식.
 * - 윗사람이 내 기록을 고쳤으면 소식. 내 요청을 승인해서 고친 것은 위의 소식과 겹쳐서 뺀다.
 */
export function attendanceAlerts(requests: RequestAlertRow[], corrections: CorrectionAlertRow[], myEmployeeId: string | null, fixable: Set<string>, since: string): AlertItem[] {
  const out: AlertItem[] = []
  for (const r of requests) {
    const mine = myEmployeeId !== null && r.employee_id === myEmployeeId
    if (r.status === '신청' && !mine && fixable.has(r.employee_id)) {
      out.push({ id: `att-todo-${r.id}`, group: 'todo', kind: '출퇴근', tone: 'info', title: `${who(r.employee?.name)}님이 출퇴근 기록을 고쳐 달라고 요청했어요`, detail: r.work_date, link: '/hr/attendance?tab=requests', at: r.created_at })
    } else if (mine && r.decided_at && r.decided_at >= since && (r.status === '승인' || r.status === '반려')) {
      out.push({
        id: `att-news-${r.id}`,
        group: 'news',
        kind: '출퇴근',
        tone: r.status === '승인' ? 'ok' : 'error',
        title: r.status === '승인' ? '출퇴근 수정 요청이 승인됐어요' : '출퇴근 수정 요청이 반려됐어요',
        detail: `${r.work_date}${r.decide_note ? ` · ${r.decide_note}` : ''}${r.decided_name ? ` · ${r.decided_name}` : ''}`,
        link: '/me',
        at: r.decided_at,
      })
    }
  }
  for (const c of corrections) {
    if (myEmployeeId === null || c.employee_id !== myEmployeeId) continue
    if (c.request_id || c.kind === '파일(본인)' || c.created_at < since) continue
    out.push({
      id: `att-fix-${c.id}`,
      group: 'news',
      kind: '출퇴근',
      tone: 'info',
      title: c.kind === '결근 확인' ? '결근으로 확인된 날이 있어요' : c.kind === '결근 확인 취소' ? '결근 확인이 풀렸어요' : '내 출퇴근 기록이 고쳐졌어요',
      detail: `${c.work_date} · ${c.reason}${c.actor_name ? ` · ${c.actor_name}` : ''}`,
      link: '/me',
      at: c.created_at,
    })
  }
  return out
}

/** 처리할 일을 먼저, 그 안에서는 새것부터 */
export function sortAlerts(items: AlertItem[]): AlertItem[] {
  return [...items].sort((a, b) => (a.group === b.group ? b.at.localeCompare(a.at) : a.group === 'todo' ? -1 : 1))
}

/** 메뉴 옆에 보여 주는 숫자: 처리할 일은 모두, 소식은 마지막으로 알림 화면을 연 뒤에 온 것만 */
export function badgeCount(items: AlertItem[], lastSeen: string): number {
  return items.filter((a) => a.group === 'todo' || a.at > lastSeen).length
}
