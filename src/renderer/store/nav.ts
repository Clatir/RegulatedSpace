/** Which page is shown. The pages themselves are listed in app/pages.ts. */
import { create } from 'zustand'

export const START_PAGE = 'todo'

export const useNav = create<{ page: string }>(() => ({ page: START_PAGE }))

export const go = (page: string): void => useNav.setState({ page })
