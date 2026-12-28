---
paths:
  - "src/renderer/**"
  - "src/main/ipc/**"
  - "src/preload/**"
  - "tests/web/**"
---

# Okno

- `null` albo brak odpowiedzi to „nie wiadomo” z powodem. Nigdy `?? 0`, nigdy pusta lista zamiast błędu odczytu: pusta mówi „nic nie ma”.
- Odczyt, który się nie udał, trzeba powiedzieć także na stronie, która tylko zbiera cudze wyniki („Do zrobienia”).
- Wybór na liście trzymaj po `id`, nie po numerze wiersza. Pasek z przyciskami nie może sam przejść na inny wpis (T160).
- „Cofnij” z dymka znika po kliknięciu, więc musi poczekać na swoją kolej, a nie przepaść, gdy coś trwa (`inTurn` w `features/slow/store.ts`).
- Odmowa w oknie zgody (`zgoda`) to wybór użytkownika: zwykły dymek, nie czerwony.
- Okno potwierdzenia: drugie kliknięcie dwukliku i przytrzymany klawisz nie potwierdzają (`components/Dialog.tsx`). Liczby z przycisku idą w poleceniu.
- Długa lista: `VirtualTable` (wszystko w pamięci) albo `PagedTable` (strony z wątku skanu). Obie mają `selected` i `marks`; własnych nie dorabiaj.
- Nazwy i ścieżki przez `shownName` (znaki zmiany kierunku pisma), dymek z długą ścieżką przez `shortPath`.
- Ustawienie widoku zapamiętuje `lib/remember.ts`. Sprawdzenie pola działa w obie strony, a ścieżki nie wolno tam zapisać (T155).
- Najmniejsze okno to 1000 × 680. Każda nowa strona trafia do `tests/e2e/strony.spec.ts`.
- W oknie nie ma zod ani typów Node; testy okna czytają pliki przez `?raw`.
