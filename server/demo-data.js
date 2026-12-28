'use strict';

/**
 * Демонстрационные адреса. Они помечаются в интерфейсе как «Пример»
 * и нужны, чтобы было видно, как выглядит заполненный список.
 * Телефоны вымышленные.
 */
const DEMO_ADDRESSES = Object.freeze([
  {
    id: 'demo-grozny-1',
    city: 'Грозный',
    address: 'ул. Мира, 14',
    who: 'Семья с детьми',
    category: 'food',
    description:
      'Двое детей, 3 и 6 лет. До конца месяца нужны крупы, молоко, растительное масло и детское питание.',
    contact: '+7 (900) 000-00-01',
    isDemo: true,
    createdAt: '2026-01-10T09:00:00.000Z',
  },
  {
    id: 'demo-grozny-2',
    city: 'Грозный',
    address: 'ул. Гагарина, 7',
    who: 'Пожилая женщина',
    category: 'medicine',
    description:
      'Нужны препараты от давления и сахарного диабета. Рецепт есть, можем показать.',
    contact: '',
    isDemo: true,
    createdAt: '2026-01-09T09:00:00.000Z',
  },
  {
    id: 'demo-grozny-3',
    city: 'Грозный',
    address: 'ул. Кирова, 23',
    who: 'Многодетная семья',
    category: 'clothing',
    description:
      'Нужна детская одежда на мальчиков 5, 8 и 11 лет, тёплые куртки на осень.',
    contact: '+7 (900) 000-00-03',
    isDemo: true,
    createdAt: '2026-01-08T09:00:00.000Z',
  },
  {
    id: 'demo-makhachkala-1',
    city: 'Махачкала',
    address: 'ул. Гамзата Цадасы, 31',
    who: 'Семья с ребёнком с инвалидностью',
    category: 'housing',
    description:
      'Не хватает части суммы за коммунальные услуги за октябрь. Есть документы о льготе.',
    contact: '',
    isDemo: true,
    createdAt: '2026-01-07T09:00:00.000Z',
  },
  {
    id: 'demo-makhachkala-2',
    city: 'Махачкала',
    address: 'пр-т Ленина, 45',
    who: 'Одинокий мужчина',
    category: 'other',
    description:
      'Нужна помощь с ремонтом инвалидной коляски: заменить камеру и настроить тормоз.',
    contact: '+7 (900) 000-00-02',
    isDemo: true,
    createdAt: '2026-01-06T09:00:00.000Z',
  },
  {
    id: 'demo-kazan-1',
    city: 'Казань',
    address: 'ул. Баумана, 9',
    who: 'Одинокая мать',
    category: 'food',
    description:
      'Нужны продукты и бытовая химия для двоих детей. Работаю, но до зарплаты не хватает.',
    contact: '+7 (900) 000-00-04',
    isDemo: true,
    createdAt: '2026-01-05T09:00:00.000Z',
  },
]);

module.exports = { DEMO_ADDRESSES };
