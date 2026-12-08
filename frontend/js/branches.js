async function loadBranches() {
  const div = document.getElementById('branches');
  if (!div) return;

  const selectedBranchId = localStorage.getItem('branchId');
  div.innerHTML = '<p class="muted">Загрузка...</p>';

  try {
    const branches = await api.getBranches();
    if (!Array.isArray(branches) || branches.length === 0) {
      div.innerHTML = '<p class="muted">Точек пока нет</p>';
      return;
    }

    div.innerHTML = '';

    branches.forEach(branch => {
      const el = document.createElement('div');
      el.className = 'card';
      
      const isSelected = selectedBranchId && Number(selectedBranchId) === branch.id;
      
      el.innerHTML = `
        <h3>${branch.name}</h3>
        <p>${branch.address}</p>
        <p>${branch.working_hours || 'Часы работы не указаны'}</p>
      `;
      
      const buttonContainer = document.createElement('div');
      buttonContainer.className = 'actions';
      
      if (isSelected) {
        const selectedBtn = document.createElement('button');
        selectedBtn.innerText = '✓ Выбрано';
        selectedBtn.disabled = true;
        buttonContainer.appendChild(selectedBtn);
      } else {
        const selectBtn = document.createElement('button');
        selectBtn.innerText = 'Выбрать';
        selectBtn.onclick = () => selectBranch(branch.id);
        buttonContainer.appendChild(selectBtn);
      }
      
      el.appendChild(buttonContainer);
      div.appendChild(el);
    });
    
    if (selectedBranchId) {
      const selectedBranch = branches.find(b => b.id === Number(selectedBranchId));
      if (selectedBranch) {
        showNotice(`Текущая точка: ${selectedBranch.name}`, 'info');
      }
    }
    
  } catch (e) {
    div.innerHTML = '';
    showNotice(e.message || 'Не удалось загрузить точки', 'error');
  }
}

function selectBranch(id) {
  localStorage.setItem('branchId', id);
  showNotice('Точка выбрана', 'success');
  loadBranches(); 
}

function goToCart() {
  const branchId = localStorage.getItem('branchId');
  if (!branchId) {
    showNotice('Сначала выберите точку', 'error');
    return;
  }
  window.location.href = 'cart.html';
}

async function initBranchesPage() {
  await loadBranches();
  
  const cartBtn = document.getElementById('go-to-cart');
  if (cartBtn) {
    cartBtn.addEventListener('click', goToCart);
  }
  
}

initBranchesPage();
