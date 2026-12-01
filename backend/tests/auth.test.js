const AuthFacade = require('../facades/AuthFacade');
const database = require('../adapters/DatabaseAdapter');

jest.mock('../adapters/DatabaseAdapter');

beforeEach(() => {
  jest.resetAllMocks();
  jest.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

test.each([true, false])('Request code for an existing user: %s', async existing => {
  database.getUserByPhone.mockResolvedValue(existing ? { id: 1 } : undefined);
  database.createClient.mockResolvedValue({ id: 1 });
  const result = await AuthFacade.requestCode('79999999999');
  expect(result.success).toBe(true);
  expect(database.createClient).toHaveBeenCalledTimes(existing ? 0 : 1);
  expect(database.saveAuthCode).toHaveBeenCalledWith('79999999999', expect.stringMatching(/^\d{4}$/));
});

test('Invalid phone does not reach the database', async () => {
  await expect(AuthFacade.requestCode('999')).rejects.toMatchObject({ status: 400 });
  expect(database.getUserByPhone).not.toHaveBeenCalled();
});

test('Failed verification does not load a user', async () => {
  database.verifyAuthCode.mockResolvedValue(false);
  await expect(AuthFacade.verifyCode('79999999999', '1234')).rejects.toMatchObject({ status: 401 });
  expect(database.getUserByPhone).not.toHaveBeenCalled();
});

test('Successful verification returns the user for session creation', async () => {
  database.verifyAuthCode.mockResolvedValue(true);
  database.getUserByPhone.mockResolvedValue({ id: 1 });
  await expect(AuthFacade.verifyCode('79999999999', '1234')).resolves.toEqual({ id: 1 });
});
