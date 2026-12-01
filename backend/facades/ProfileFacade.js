const DatabaseAdapter = require('../adapters/DatabaseAdapter');
const { httpError } = require('../errors');
const { isPositiveInteger } = require('../validation');

class ProfileFacade {
  validateUserId(userId) {
    if (!isPositiveInteger(userId)) throw httpError(400, 'Некорректный ID пользователя');
  }

  async getProfile(userId) {
    this.validateUserId(userId);
    const user = await DatabaseAdapter.getUserById(userId);
    if (!user) throw httpError(404, 'Пользователь не найден');
    return user;
  }

  async updateEmail(userId, value) {
    this.validateUserId(userId);
    if (typeof value !== 'string') {
      throw httpError(400, 'Введите корректный адрес почты');
    }
    const email = value.trim();
    // Matches the HTML email input syntax; an empty value clears optional email.
    const emailPattern = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;
    if (email.length > 254 || (email && !emailPattern.test(email))) {
      throw httpError(400, 'Введите корректный адрес почты');
    }
    const user = await DatabaseAdapter.updateUserEmail(userId, email || null);
    if (!user) throw httpError(404, 'Пользователь не найден');
    return user;
  }
}

module.exports = new ProfileFacade();
