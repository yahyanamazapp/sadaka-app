'use strict';

/**
 * Демонстрационные адреса. Они помечаются в интерфейсе как «Пример»
 * и нужны, чтобы было видно, как выглядит заполненный список.
 * Адреса и телефоны вымышленные.
 */
const DEMO_ADDRESSES = Object.freeze([
  {
    id: 'demo-nazran-1',
    city: 'Назрань',
    address: 'пр-т Базоркина, 14',
    who: 'Семья с детьми',
    category: 'food',
    description:
      'Двое детей, 3 и 6 лет. До конца месяца нужны крупы, молоко, растительное масло и детское питание.',
    contact: '+7 (900) 000-00-01',
    isDemo: true,
    createdAt: '2026-01-09T09:00:00.000Z',
  },
  {
    id: 'demo-nazran-2',
    city: 'Назрань',
    address: 'ул. Московская, 31',
    who: 'Пожилая женщина',
    category: 'medicine',
    description:
      'Нужны препараты от давления и сахарного диабета. Рецепт есть, можем показать.',
    contact: '',
    isDemo: true,
    createdAt: '2026-01-08T09:00:00.000Z',
  },
  {
    id: 'demo-nazran-3',
    city: 'Назрань',
    address: 'ул. Плиева, 22',
    who: 'Многодетная семья',
    category: 'clothing',
    description:
      'Нужна детская одежда на мальчиков 5, 8 и 11 лет, тёплые куртки на осень.',
    contact: '+7 (900) 000-00-02',
    isDemo: true,
    createdAt: '2026-01-07T09:00:00.000Z',
  },
  {
    id: 'demo-sunzha-1',
    city: 'Сунжа',
    address: 'ул. Ленина, 34',
    who: 'Семья с ребёнком с инвалидностью',
    category: 'housing',
    description:
      'Не хватает части суммы за коммунальные услуги за октябрь. Есть документы о льготе.',
    contact: '',
    isDemo: true,
    createdAt: '2026-01-06T09:00:00.000Z',
  },
  {
    id: 'demo-magas-1',
    city: 'Магас',
    address: 'пр-т И. Зязикова, 9',
    who: 'Семья с детьми',
    category: 'food',
    description:
      'Нужны продукты и бытовая химия для двоих детей. Работаю, но до зарплаты не хватает.',
    contact: '+7 (900) 000-00-03',
    isDemo: true,
    createdAt: '2026-01-05T09:00:00.000Z',
  },
  {
    id: 'demo-karabulak-1',
    city: 'Карабулак',
    address: 'ул. Осканова, 16',
    who: 'Одинокий мужчина',
    category: 'other',
    description:
      'Нужна помощь с ремонтом инвалидной коляски: заменить камеру и настроить тормоз.',
    contact: '+7 (900) 000-00-04',
    isDemo: true,
    createdAt: '2026-01-04T09:00:00.000Z',
  },
  {
    id: 'demo-malgobek-1',
    city: 'Малгобек',
    address: 'ул. Осканова, 11',
    who: 'Одинокая мать',
    category: 'food',
    description:
      'Нужны продукты на неделю для себя и двоих детей. Помощь нужна до конца месяца.',
    contact: '',
    isDemo: true,
    createdAt: '2026-01-03T09:00:00.000Z',
  },
  {
    id: 'demo-ekazhevo-1',
    city: 'Экажево',
    address: 'ул. Центральная, 8',
    who: 'Семья с детьми',
    category: 'clothing',
    description: 'Нужна тёплая одежда и обувь для двоих детей 7 и 10 лет.',
    contact: '',
    isDemo: true,
    createdAt: '2026-01-02T09:00:00.000Z',
  },
  {
    id: 'demo-dzheyrakh-1',
    city: 'Джейрах',
    address: 'ул. Центральная, 2',
    who: 'Пожилой человек',
    category: 'medicine',
    description:
      'Нужны лекарства от давления на месяц. Добраться до аптеки самостоятельно не получается.',
    contact: '+7 (900) 000-00-05',
    isDemo: true,
    createdAt: '2026-01-01T09:00:00.000Z',
  },
]);

module.exports = { DEMO_ADDRESSES };
