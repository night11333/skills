// 'later' 메뉴의 화면: 아직 만들지 않은 메뉴라고 알리고, Claude 에게 할 말을 보여 준다.
import { Copy } from 'lucide-react'
import { Badge, Button, Card, PageHeader, useToast } from '@/components/ui'
import type { LaterMenu } from '@/domain/config'

export function LaterPage({ menu }: { menu: LaterMenu }) {
  const toast = useToast()

  async function copy() {
    try {
      await navigator.clipboard.writeText(menu.say)
      toast.ok('복사했어요. Claude 에게 붙여 넣어요.')
    } catch {
      toast.err('복사하지 못했어요. 문장을 직접 골라 복사해 주세요.')
    }
  }

  return (
    <>
      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-2">
            {menu.label}
            <Badge tone="sand">나중에</Badge>
          </span>
        }
      />
      <Card className="max-w-xl">
        <div className="space-y-3 p-4">
          <p className="text-sm leading-relaxed text-slate-700">아직 만들지 않은 메뉴예요. Claude 에게 이렇게 말하면 만들 수 있어요.</p>
          <p className="rounded-lg bg-sand-100 px-3 py-2.5 text-sm leading-relaxed break-words text-slate-900 select-all">{menu.say}</p>
          <Button icon={<Copy className="h-4 w-4" />} onClick={() => void copy()}>
            복사
          </Button>
        </div>
      </Card>
    </>
  )
}
