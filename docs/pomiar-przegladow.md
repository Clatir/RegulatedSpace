# Pomiar jakości przeglądów

Jeden wiersz na PR z kodem: rundy po kolei, poziom, zakres, liczba uwag według wagi, ile poprawionych, ile na później
(wzór FI D107). Wagi: critical / high / medium / low / nit.

| PR | Wersja | Rundy |
| --- | --- | --- |
| [1](https://github.com/Clatir/RegulatedSpace/pull/1) | 0.1.0 | **1:** silnik (xhigh, 18 uwag), pomocnik (xhigh, 16), okno, aktualizacje i CI (high, 13 poprawionych); wag nie zapisano, nic nie blokowało. Poprawione poza kilkoma z ostatniego, które są w „Braki do wersji” w postępie. **2:** tylko poprawki (xhigh): 2 medium, 5 low; poprawione poza częścią jednej low (instalator uruchomiony ręcznie w trakcie skanu) |
| [2](https://github.com/Clatir/RegulatedSpace/pull/2) | 0.2.0 | **1:** pomocnik (xhigh): 2 high, reszta medium i low, razem 14; okno (high, wag nie zapisano). Wszystkie poprawione. **2:** tylko poprawki pomocnika (xhigh): 4 medium, 2 low; poprawione. Osobno skan kilku dysków (xhigh): 3 medium, 4 low; poprawione |
| [3](https://github.com/Clatir/RegulatedSpace/pull/3) | 0.3.0 | **1:** okno (xhigh): 14; kwarantanna (xhigh, wag nie zapisano): 19, poprawione poza jedną odłożoną na po wydaniu. **2:** tylko poprawki okna (xhigh): 1 high, 6 medium, 5 low; poprawione. **Wrogi przegląd usuwania** (xhigh), 1: 1 blokująca, 2 high, 6 low; poprawione. 2, tylko poprawki: 1 blokująca, 2 high, 7 low; poprawione. 3, tylko poprawki: 2 blokujące, 1 high, 4 low. 4, tylko poprawki: 3 blokujące, 1 high, 3 low. 5: 1 blokująca, 2 high, 2 low. 6: 0 blokujących, 1 high, 2 low; poprawione, na później zostaje zapis dziennika zmian przez uchwyt folderu. **Drugi odczyt skanu** (xhigh): 0 blokujących, 3 high, 6 low; poprawione poza 2 low. **Liczby** w całej paczce (xhigh): poprawione |
| [4](https://github.com/Clatir/RegulatedSpace/pull/4) | 0.4.0 | **1** i **2:** wag nie zapisano; poprawione. **3**, tylko poprawki (xhigh): 1 high (rozdzielona baza czekała w kwarantannie na zgodę), 5 low; poprawione, łata zastąpiona prostszym kodem. **Wyłączanie i kończenie w „Co zamula”** (xhigh), 1: 1 blokująca, 1 high, 10 low; poprawione. 2, tylko poprawki: 0 blokujących, 5 high, 11 low; poprawione. 3, tylko poprawki: 0 blokujących, 0 high, 2 low; poprawki w 0.5.0 |
| – | 0.5.0 | **1** (high): 25 uwag, w tym 1 blokująca; poprawione. **2**, tylko poprawki (high): 2 poważne, 6 drobnych; poprawione. Bez trzeciej rundy: poprawki drugiej to jedna reguła porównania dysku i zdania, 17 testów padało na starym kodzie |
| – | 0.6.0 | **1:** szukanie i duplikaty (xhigh): 2 blokujące, 4 high, 6 medium, 3 low; wszystkie poprawione |
