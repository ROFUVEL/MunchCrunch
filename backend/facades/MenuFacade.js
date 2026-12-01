const DatabaseAdapter = require('../adapters/DatabaseAdapter');
const BranchFacade = require('./BranchFacade');

class MenuFacade {
  async getCatalog() {
    return DatabaseAdapter.getCatalog();
  }

  async getCategories() {
    return DatabaseAdapter.getCategories();
  }

  async getMenu(branchId) {
    await BranchFacade.getBranchById(branchId);
    return DatabaseAdapter.getMenuByBranch(branchId);
  }
}

module.exports = new MenuFacade();
