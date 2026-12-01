const DatabaseAdapter = require('../adapters/DatabaseAdapter');
const { httpError } = require('../errors');
const { isPositiveInteger } = require('../validation');

class BranchFacade {
  async getBranches() {
    return DatabaseAdapter.getBranches();
  }

  async getBranchById(branchId) {
    if (!isPositiveInteger(branchId)) throw httpError(400, 'Некорректный ID ресторана');
    const branch = await DatabaseAdapter.getBranchById(branchId);
    if (!branch) throw httpError(404, 'Ресторан не найден');
    return branch;
  }
}

module.exports = new BranchFacade();
