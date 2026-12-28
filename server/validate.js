'use strict';

const CATEGORIES = Object.freeze(['food', 'clothing', 'medicine', 'housing', 'other']);

const LIMITS = Object.freeze({
  city: 80,
  address: 160,
  who: 80,
  description: 600,
  contact: 120,
});

function cleanSingleLine(value) {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanMultiline(value) {
  if (typeof value !== 'string') return '';
  return value
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]+/g, ' ')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function capitalizeFirst(value) {
  if (!value) return '';
  return value.charAt(0).toLocaleUpperCase('ru-RU') + value.slice(1);
}

/**
 * Проверяет и нормализует данные формы.
 * Возвращает { data, errors }, где errors — объект «поле → сообщение».
 */
function validateAddress(input) {
  const source = input && typeof input === 'object' ? input : {};
  const errors = {};

  const city = capitalizeFirst(cleanSingleLine(source.city));
  const address = cleanSingleLine(source.address);
  const who = cleanSingleLine(source.who);
  const category = cleanSingleLine(source.category);
  const description = cleanMultiline(source.description);
  const contact = cleanSingleLine(source.contact);

  if (!city) {
    errors.city = 'Укажите город или село.';
  } else if (city.length < 2) {
    errors.city = 'Название города или села слишком короткое.';
  } else if (city.length > LIMITS.city) {
    errors.city = `Название слишком длинное (до ${LIMITS.city} символов).`;
  }

  if (!address) {
    errors.address = 'Укажите улицу и дом.';
  } else if (address.length < 3) {
    errors.address = 'Адрес слишком короткий.';
  } else if (address.length > LIMITS.address) {
    errors.address = `Адрес слишком длинный (до ${LIMITS.address} символов).`;
  }

  if (!who) {
    errors.who = 'Напишите, кто нуждается в помощи.';
  } else if (who.length < 2) {
    errors.who = 'Слишком короткое описание — напишите чуть подробнее.';
  } else if (who.length > LIMITS.who) {
    errors.who = `Слишком длинно (до ${LIMITS.who} символов).`;
  }

  if (!category || !CATEGORIES.includes(category)) {
    errors.category = 'Выберите, что нужно.';
  }

  if (!description) {
    errors.description = 'Добавьте описание.';
  } else if (description.length < 10) {
    errors.description = 'Опишите, что нужно, — хотя бы 10 символов.';
  } else if (description.length > LIMITS.description) {
    errors.description = `Описание слишком длинное (до ${LIMITS.description} символов).`;
  }

  if (contact.length > LIMITS.contact) {
    errors.contact = `Контакт слишком длинный (до ${LIMITS.contact} символов).`;
  }

  if (source.consent !== true) {
    errors.consent = 'Нужно согласие на публикацию адреса.';
  }

  const data = {
    city,
    address,
    who,
    category: CATEGORIES.includes(category) ? category : '',
    description,
    contact,
  };

  return { data, errors };
}

module.exports = {
  CATEGORIES,
  LIMITS,
  cleanSingleLine,
  validateAddress,
};
