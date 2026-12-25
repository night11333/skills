// 주소의 메뉴 key 로 설정 파일의 메뉴를 찾아 맞는 화면을 보여 준다.
import { useParams } from 'react-router-dom'
import { NotFound } from '@/components/NotFound'
import { findMenu } from '@/domain/config'
import { config } from '@/lib/config'
import { LaterPage } from './LaterPage'
import { RecordsPage } from './RecordsPage'

export default function MenuPage() {
  const { menuKey } = useParams()
  const menu = findMenu(config, menuKey)
  if (!menu) return <NotFound />
  // 메뉴를 옮기면 화면의 상태(열린 창, 보기 설정)를 새로 시작한다.
  return menu.when === 'now' ? <RecordsPage key={menu.key} menu={menu} /> : <LaterPage menu={menu} />
}
