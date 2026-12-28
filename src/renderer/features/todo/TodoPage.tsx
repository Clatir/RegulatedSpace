import { EmptyState, PageFrame } from '../../components/ui'
import { go } from '../../store/nav'

export function TodoPage() {
  return (
    <PageFrame title="Do zrobienia" fill>
      <EmptyState
        why="Tu będzie lista rzeczy do zrobienia, od największego zysku. Zacznij od skanu dysku – pokaże, co zajmuje miejsce."
        action={{ label: 'Przejdź do Dysku', run: () => go('disk') }}
      />
    </PageFrame>
  )
}
