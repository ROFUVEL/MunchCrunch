const DatabaseAdapter = require('../adapters/DatabaseAdapter');
const { httpError } = require('../errors');
const { randomInt } = require('node:crypto');
const { isValidPhone } = require('../validation');

class AuthFacade {
  async requestCode(phone) {
    if (!isValidPhone(phone)) {
      throw httpError(400, 'Введите корректный номер телефона');
    }

    let user = await DatabaseAdapter.getUserByPhone(phone);
    if (!user) {
      user = await DatabaseAdapter.createClient(phone);
    }

    const code = String(randomInt(0, 10000)).padStart(4, '0');

    await DatabaseAdapter.saveAuthCode(phone, code);

    console.log(`[2FA] Код для ${phone}: ${code}`);

    return { success: true, message: 'Код подтверждения выведен в консоль сервера', phone };
  }

  async verifyCode(phone, code) {
    if (!isValidPhone(phone)) {
      throw httpError(400, 'Введите корректный номер телефона');
    }

    if (typeof code !== 'string' || !/^\d{4}$/.test(code)) {
      throw httpError(400, 'Код должен содержать 4 цифры');
    }

    const isValid = await DatabaseAdapter.verifyAuthCode(phone, code);

    if (!isValid) {
      throw httpError(401, 'Неверный или просроченный код');
    }

    const user = await DatabaseAdapter.getUserByPhone(phone);
    if (!user) {
      throw httpError(404, 'Пользователь не найден');
    }

    return user;
  }
}

module.exports = new AuthFacade();
