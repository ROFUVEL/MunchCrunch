const database = require('../adapters/DatabaseAdapter');
const MenuFacade = require('../facades/MenuFacade');
const ProfileFacade = require('../facades/ProfileFacade');
const OrderFacade = require('../facades/OrderFacade');

jest.mock('../adapters/DatabaseAdapter');
beforeEach(() => jest.resetAllMocks());

test('Menu rejects invalid and missing restaurants before loading dishes', async () => {
  await expect(MenuFacade.getMenu(NaN)).rejects.toMatchObject({ status: 400 });
  expect(database.getBranchById).not.toHaveBeenCalled();
  await expect(MenuFacade.getMenu(1)).rejects.toMatchObject({ status: 404 });
  expect(database.getMenuByBranch).not.toHaveBeenCalled();
});

test('An existing restaurant can have an empty menu', async () => {
  database.getBranchById.mockResolvedValue({ id: 1 });
  database.getMenuByBranch.mockResolvedValue([]);
  await expect(MenuFacade.getMenu(1)).resolves.toEqual([]);
});

test.each([[' person@example.com ', 'person@example.com'], ['', null]])('Profile normalizes email %j', async (value, saved) => {
  database.updateUserEmail.mockResolvedValue({ id: 1, email: saved });
  await expect(ProfileFacade.updateEmail(1, value)).resolves.toEqual({ id: 1, email: saved });
  expect(database.updateUserEmail).toHaveBeenCalledWith(1, saved);
});

test('Invalid email is rejected before saving', async () => {
  await expect(ProfileFacade.updateEmail(1, 'a b@example.com')).rejects.toMatchObject({ status: 400 });
  expect(database.updateUserEmail).not.toHaveBeenCalled();
});

test('Order history checks that the account exists', async () => {
  await expect(OrderFacade.getUserOrders(1)).rejects.toMatchObject({ status: 404 });
  expect(database.getUserOrders).not.toHaveBeenCalled();
});
