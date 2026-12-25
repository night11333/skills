// 기록을 넣거나 고치는 창. 칸은 설정 파일의 columns 대로 그린다.
import { Trash2 } from 'lucide-react'
import { useId, useState } from 'react'
import { Button, Checkbox, Field, Input, Modal, Note, Select, Textarea, useConfirm, useToast } from '@/components/ui'
import type { Column, NowMenu } from '@/domain/config'
import { dateKo, kstDateOf } from '@/domain/dates'
import { removeToast } from '@/domain/google'
import { checkValues, toData, toFormValues, type RecordRow } from '@/domain/records'
import { useAddRecord, useDeleteRecord, useUpdateRecord } from '@/lib/data'
import { useCalendarSync } from './useCalendarSync'

const message = (e: unknown) => (e instanceof Error ? e.message : String(e))

/** 칸 하나의 입력 부품 */
function ColumnInput({ column, value, onChange }: { column: Column; value: string | boolean; onChange: (v: string | boolean) => void }) {
  const text = typeof value === 'string' ? value : ''
  switch (column.type) {
    case 'longtext':
      return <Textarea rows={4} value={text} onChange={(e) => onChange(e.target.value)} />
    case 'date':
      return <Input type="date" value={text} onChange={(e) => onChange(e.target.value)} />
    case 'select':
      return (
        <Select value={text} onChange={(e) => onChange(e.target.value)}>
          <option value="">고르기</option>
          {column.options.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
          {text && !column.options.includes(text) && <option value={text}>{text} (목록에 없음)</option>}
        </Select>
      )
    case 'check':
      return <Checkbox checked={value === true} onChange={onChange} label={column.label} className="h-9" />
    default:
      return <Input type="text" value={text} onChange={(e) => onChange(e.target.value)} />
  }
}

/** record 가 없으면 새 기록을 넣고, 있으면 그 기록을 고친다. */
export function RecordForm({ menu, record, onClose }: { menu: NowMenu; record: RecordRow | null; onClose: () => void }) {
  const formId = useId()
  const toast = useToast()
  const confirm = useConfirm()
  const add = useAddRecord()
  const update = useUpdateRecord()
  const remove = useDeleteRecord()
  const calendar = useCalendarSync(menu)
  const [values, setValues] = useState(() => toFormValues(menu.columns, record?.data))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [failure, setFailure] = useState<string | null>(null)
  const [busy, setBusy] = useState<'save' | 'confirm' | 'delete' | null>(null)
  const waiting = record !== null && !record.confirmed
  const madeOn = record ? dateKo(kstDateOf(record.created_at), true) : ''

  /** 저장한다. alsoConfirm 이면 확인한 것으로도 바꾼다. */
  async function save(alsoConfirm: boolean) {
    const found = checkValues(menu.columns, values)
    setErrors(found)
    if (Object.keys(found).length > 0) return
    setBusy(alsoConfirm ? 'confirm' : 'save')
    setFailure(null)
    try {
      if (record) {
        const data = toData(menu.columns, values, record.data)
        const saved = await update.mutateAsync({ id: record.id, patch: alsoConfirm ? { data, confirmed: true } : { data } })
        toast.ok(alsoConfirm ? '확인했어요.' : '고친 내용을 저장했어요.')
        calendar.push(saved.id)
      } else {
        // 내가 직접 넣는 기록은 처음부터 확인한 것으로 저장된다.
        const saved = await add.mutateAsync({ menu: menu.key, data: toData(menu.columns, values) })
        toast.ok('기록을 넣었어요.')
        calendar.push(saved.id)
      }
      // 캘린더에 올리는 것은 기다리지 않고 창을 닫는다. 결과는 알림으로 따로 온다.
      onClose()
    } catch (e) {
      setFailure(message(e))
      setBusy(null)
    }
  }

  async function onDelete() {
    if (!record) return
    const ok = await confirm({ title: '이 기록을 지울까요?', message: '지우면 되돌릴 수 없어요.', ok: '지우기', danger: true })
    if (!ok) return
    setBusy('delete')
    setFailure(null)
    try {
      // 캘린더에 올린 일정이 있으면 먼저 지운다. 지우지 못해도 기록은 지운다.
      const unlinked = await calendar.remove(record.id)
      await remove.mutateAsync(record.id)
      toast.ok('기록을 지웠어요.')
      const note = removeToast(unlinked)
      if (note) toast[note.tone](note.text)
      onClose()
    } catch (e) {
      setFailure(message(e))
      setBusy(null)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={record ? '기록 고치기' : '새 기록 넣기'}
      sub={madeOn ? `${menu.label} · ${madeOn}에 만든 기록` : menu.label}
      footer={
        <>
          {record && (
            <Button variant="ghost" className="mr-auto text-red-700" icon={<Trash2 className="h-4 w-4" />} loading={busy === 'delete'} disabled={busy !== null} onClick={() => void onDelete()}>
              지우기
            </Button>
          )}
          <Button onClick={onClose} disabled={busy !== null}>
            취소
          </Button>
          <Button type="submit" form={formId} variant={waiting ? 'secondary' : 'primary'} loading={busy === 'save'} disabled={busy !== null}>
            저장
          </Button>
          {waiting && (
            <Button variant="primary" loading={busy === 'confirm'} disabled={busy !== null} onClick={() => void save(true)}>
              확인
            </Button>
          )}
        </>
      }
    >
      <form
        id={formId}
        className="grid gap-3 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault()
          void save(false)
        }}
      >
        {waiting && (
          <Note tone="warn" className="sm:col-span-2">
            {record?.source === 'claude' ? 'Claude 가 넣은 기록이에요.' : '아직 확인하지 않은 기록이에요.'} 내용을 살펴보고 맞으면 '확인'을 눌러요.
          </Note>
        )}
        {failure && (
          <Note tone="error" className="sm:col-span-2">
            {failure}
          </Note>
        )}
        {menu.columns.map((column) => (
          <Field
            key={column.key}
            label={column.type === 'check' ? '' : column.label}
            required={column.required && column.type !== 'check'}
            error={errors[column.key]}
            className={column.type === 'longtext' ? 'sm:col-span-2' : undefined}
          >
            <ColumnInput column={column} value={values[column.key]} onChange={(v) => setValues((old) => ({ ...old, [column.key]: v }))} />
          </Field>
        ))}
      </form>
    </Modal>
  )
}
