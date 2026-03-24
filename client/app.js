let cart = [];
let products = [];
let categories = [];

const barcodeInput = document.getElementById('barcode-input');
const cartBody = document.getElementById('cart-body');
const grandTotalEl = document.getElementById('grand-total');
const billDiscountVal = document.getElementById('bill-discount-val');
const billDiscountType = document.getElementById('bill-discount-type');

// Initialize
document.addEventListener('DOMContentLoaded', () => {
    loadProducts();
    loadCategories();
    barcodeInput.focus();

    // Keep focus
    document.addEventListener('click', (e) => {
        const isClickInsideInput = barcodeInput.contains(e.target);
        const isClickInsideModal = document.querySelector('.modal:not([style*="display: none"])')?.contains(e.target);
        const isInteractive = e.target.tagName === 'BUTTON' || e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT';

        if (!isClickInsideInput && !isClickInsideModal && !isInteractive) {
            barcodeInput.focus();
        }
    });

    // Barcode Scanner / Enter Key
    barcodeInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            const query = barcodeInput.value.trim();
            if (query) {
                handleScan(query);
            }
        }
    });

    billDiscountVal.addEventListener('input', updateGrandTotal);
    billDiscountType.addEventListener('change', updateGrandTotal);
});

function showScreen(screenId) {
    document.querySelectorAll('.screen').forEach(s => s.style.display = 'none');
    document.getElementById(screenId).style.display = 'block';
    if (screenId === 'pos-screen') barcodeInput.focus();
    if (screenId === 'inventory-screen') loadInventory();
}

// --- POS Logic ---
async function handleScan(query) {
    try {
        const response = await fetch(`/api/products/search?q=${encodeURIComponent(query)}`);
        const results = await response.json();

        if (results.length === 1) {
            addToCart(results[0]);
            barcodeInput.value = '';
        } else if (results.length > 1) {
            showSearchModal(results);
        } else {
            alert('Product not found');
            barcodeInput.select();
        }
    } catch (err) {
        console.error(err);
    }
}

function showSearchModal(results) {
    const list = document.getElementById('search-results-list');
    list.innerHTML = '';
    results.forEach(p => {
        const div = document.createElement('div');
        div.style.padding = '10px';
        div.style.borderBottom = '1px solid #eee';
        div.style.cursor = 'pointer';
        div.innerHTML = `<strong>${p.name}</strong> - LKR ${p.selling_price.toFixed(2)} (${p.barcode})`;
        div.onclick = () => {
            addToCart(p);
            closeSearchModal();
            barcodeInput.value = '';
        };
        list.appendChild(div);
    });
    document.getElementById('search-modal').style.display = 'flex';
}

function closeSearchModal() {
    document.getElementById('search-modal').style.display = 'none';
    barcodeInput.focus();
}

function addToCart(product) {
    const existing = cart.find(item => item.id === product.id);
    if (existing) {
        existing.quantity++;
    } else {
        cart.push({
            id: product.id,
            name: product.name,
            selling_price: product.selling_price,
            cost_price: product.cost_price,
            quantity: 1,
            discount_amount: 0,
            discount_type: 'amount'
        });
    }
    renderCart();
    barcodeInput.focus();
}

function renderCart() {
    cartBody.innerHTML = '';
    cart.forEach((item, index) => {
        const subtotal = calculateItemSubtotal(item);
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td>${item.name}</td>
            <td><input type="number" value="${item.quantity}" min="1" onchange="updateQty(${index}, this.value)"></td>
            <td>${item.selling_price.toFixed(2)}</td>
            <td>
                <input type="number" value="${item.discount_amount}" step="0.01" onchange="updateItemDiscount(${index}, this.value)">
                <select onchange="updateItemDiscountType(${index}, this.value)">
                    <option value="amount" ${item.discount_type === 'amount' ? 'selected' : ''}>LKR</option>
                    <option value="percent" ${item.discount_type === 'percent' ? 'selected' : ''}>%</option>
                </select>
            </td>
            <td>${subtotal.toFixed(2)}</td>
            <td><button onclick="removeFromCart(${index})">X</button></td>
        `;
        cartBody.appendChild(tr);
    });
    updateGrandTotal();
}

function calculateItemSubtotal(item) {
    const base = item.selling_price * item.quantity;
    if (item.discount_type === 'percent') {
        return base - (base * (item.discount_amount / 100));
    }
    return base - (item.discount_amount * item.quantity);
}

function updateQty(index, val) {
    cart[index].quantity = parseFloat(val) || 1;
    renderCart();
}

function updateItemDiscount(index, val) {
    cart[index].discount_amount = parseFloat(val) || 0;
    renderCart();
}

function updateItemDiscountType(index, val) {
    cart[index].discount_type = val;
    renderCart();
}

function removeFromCart(index) {
    cart.splice(index, 1);
    renderCart();
}

function updateGrandTotal() {
    let total = cart.reduce((sum, item) => sum + calculateItemSubtotal(item), 0);
    const discVal = parseFloat(billDiscountVal.value) || 0;
    const discType = billDiscountType.value;

    let finalTotal = total;
    if (discType === 'percent') {
        finalTotal = total - (total * (discVal / 100));
    } else {
        finalTotal = total - discVal;
    }

    grandTotalEl.innerText = finalTotal.toFixed(2);
}

function clearCart() {
    cart = [];
    billDiscountVal.value = 0;
    renderCart();
    barcodeInput.focus();
}

async function checkout(method) {
    if (cart.length === 0) return alert('Cart is empty');

    const total_amount = cart.reduce((sum, item) => sum + (item.selling_price * item.quantity), 0);
    const final_amount = parseFloat(grandTotalEl.innerText);
    const discount_amount = total_amount - final_amount;

    const saleData = {
        total_amount,
        discount_amount,
        final_amount,
        payment_method: method,
        items: cart.map(item => ({
            product_id: item.id,
            quantity: item.quantity,
            unit_price: item.selling_price,
            discount_amount: (item.selling_price * item.quantity) - calculateItemSubtotal(item),
            total_price: calculateItemSubtotal(item),
            cost_price: item.cost_price
        }))
    };

    try {
        const response = await fetch('/api/sales', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(saleData)
        });
        const result = await response.json();
        if (result.sale_id) {
            printReceipt(saleData, result.sale_id);
            clearCart();
            loadProducts(); // Refresh for stock check
            alert('Sale completed!');
        }
    } catch (err) {
        console.error(err);
        alert('Sale failed');
    }
}

// --- Printing ---
function printReceipt(saleData, saleId) {
    const container = document.getElementById('receipt-container');
    const now = new Date().toLocaleString();
    let itemsHtml = saleData.items.map(item => {
        const product = cart.find(p => p.id === item.product_id) || { name: 'Item' };
        return `<div>${product.name} x ${item.quantity} = ${item.total_price.toFixed(2)}</div>`;
    }).join('');

    container.innerHTML = `
        <div style="text-align:center;">
            <h3>RETAIL SHOP</h3>
            <p>ID: ${saleId}</p>
            <p>${now}</p>
            <hr>
        </div>
        ${itemsHtml}
        <hr>
        <div>Discount: ${saleData.discount_amount.toFixed(2)}</div>
        <div style="font-weight:bold;">TOTAL: ${saleData.final_amount.toFixed(2)}</div>
        <div>Method: ${saleData.payment_method}</div>
        <hr>
        <div style="text-align:center;">Thank you, come again</div>
    `;
    window.print();
}

// --- Inventory & Product logic ---
async function loadProducts() {
    const res = await fetch('/api/products');
    products = await res.json();
    checkLowStock();
}

function checkLowStock() {
    const lowStockItems = products.filter(p => p.stock_quantity <= p.low_stock_threshold);
    if (lowStockItems.length > 0) {
        console.warn('Low stock alert', lowStockItems);
    }
}

async function loadCategories() {
    const res = await fetch('/api/categories');
    categories = await res.json();
    const select = document.getElementById('p-category');
    select.innerHTML = '<option value="">Select Category</option>';
    categories.forEach(c => {
        select.innerHTML += `<option value="${c.id}">${c.name}</option>`;
    });
}

function loadInventory() {
    const body = document.getElementById('inventory-body');
    body.innerHTML = '';
    products.forEach(p => {
        const isLow = p.stock_quantity <= p.low_stock_threshold;
        const tr = document.createElement('tr');
        if (isLow) tr.className = 'low-stock';
        tr.innerHTML = `
            <td>${p.barcode}</td>
            <td>${p.name}</td>
            <td>${p.category_name || '-'}</td>
            <td>${p.cost_price.toFixed(2)}</td>
            <td>${p.selling_price.toFixed(2)}</td>
            <td>${p.stock_quantity}</td>
            <td>${p.low_stock_threshold}</td>
            <td>
                <button onclick="editProduct(${p.id})">Edit</button>
                <button onclick="addStockPrompt(${p.id})">+Stock</button>
                <button onclick="deleteProduct(${p.id})">Delete</button>
            </td>
        `;
        body.appendChild(tr);
    });
}

// --- Modals & CRUD ---
function openProductModal() {
    document.getElementById('modal-title').innerText = 'Add Product';
    document.getElementById('p-id').value = '';
    document.getElementById('p-name').value = '';
    document.getElementById('p-category').value = '';
    document.getElementById('p-barcode').value = '';
    document.getElementById('p-cost').value = '';
    document.getElementById('p-selling').value = '';
    document.getElementById('p-stock').value = '';
    document.getElementById('p-min').value = 5;
    document.getElementById('product-modal').style.display = 'flex';
}

function closeProductModal() {
    document.getElementById('product-modal').style.display = 'none';
}

async function saveProduct() {
    const id = document.getElementById('p-id').value;
    const data = {
        name: document.getElementById('p-name').value,
        category_id: document.getElementById('p-category').value || null,
        barcode: document.getElementById('p-barcode').value,
        cost_price: parseFloat(document.getElementById('p-cost').value),
        selling_price: parseFloat(document.getElementById('p-selling').value),
        stock_quantity: parseInt(document.getElementById('p-stock').value),
        low_stock_threshold: parseInt(document.getElementById('p-min').value)
    };

    const url = id ? `/api/products/${id}` : '/api/products';
    const method = id ? 'PUT' : 'POST';

    await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
    });

    closeProductModal();
    await loadProducts();
    loadInventory();
}

function editProduct(id) {
    const p = products.find(prod => prod.id === id);
    if (!p) return;

    document.getElementById('modal-title').innerText = 'Edit Product';
    document.getElementById('p-id').value = p.id;
    document.getElementById('p-name').value = p.name;
    document.getElementById('p-category').value = p.category_id || '';
    document.getElementById('p-barcode').value = p.barcode;
    document.getElementById('p-cost').value = p.cost_price;
    document.getElementById('p-selling').value = p.selling_price;
    document.getElementById('p-stock').value = p.stock_quantity;
    document.getElementById('p-min').value = p.low_stock_threshold;
    document.getElementById('product-modal').style.display = 'flex';
}

async function deleteProduct(id) {
    if (confirm('Are you sure?')) {
        await fetch(`/api/products/${id}`, { method: 'DELETE' });
        await loadProducts();
        loadInventory();
    }
}

async function addStockPrompt(id) {
    const qty = prompt('Enter quantity to add:');
    if (qty && !isNaN(qty)) {
        await fetch('/api/inventory/add-stock', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ product_id: id, quantity: parseInt(qty) })
        });
        await loadProducts();
        loadInventory();
    }
}

// Categories
function openCategoryModal() {
    document.getElementById('category-modal').style.display = 'flex';
    renderCategoryList();
}

function closeCategoryModal() {
    document.getElementById('category-modal').style.display = 'none';
}

async function saveCategory() {
    const name = document.getElementById('cat-name').value;
    if (!name) return;
    await fetch('/api/categories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name })
    });
    document.getElementById('cat-name').value = '';
    await loadCategories();
    renderCategoryList();
}

function renderCategoryList() {
    const list = document.getElementById('category-list');
    list.innerHTML = '';
    categories.forEach(c => {
        list.innerHTML += `<li>${c.name}</li>`;
    });
}

// Reports logic
async function loadDailyReport() {
    const res = await fetch('/api/reports/daily');
    const data = await res.json();
    renderReportTable(data, 'Daily Sales Report');
}

async function loadMonthlyReport() {
    const res = await fetch('/api/reports/monthly');
    const data = await res.json();
    renderReportTable(data, 'Monthly Sales Report');
}

function renderReportTable(data, title) {
    let html = `<h3>${title}</h3><button onclick="printReport()">Print Report</button><table><thead><tr><th>ID</th><th>Time</th><th>Total</th><th>Method</th></tr></thead><tbody>`;
    data.forEach(s => {
        html += `<tr><td>${s.id}</td><td>${new Date(s.timestamp).toLocaleString()}</td><td>${s.final_amount.toFixed(2)}</td><td>${s.payment_method}</td></tr>`;
    });
    html += '</tbody></table>';
    document.getElementById('report-content').innerHTML = html;
}

async function loadProfitLoss() {
    const res = await fetch('/api/reports/profit-loss');
    const data = await res.json();
    document.getElementById('report-content').innerHTML = `
        <div id="print-area">
            <h3>Today's Profit/Loss</h3>
            <p>Total Revenue: LKR ${data.total_revenue?.toFixed(2) || '0.00'}</p>
            <p>Total Cost: LKR ${data.total_cost?.toFixed(2) || '0.00'}</p>
            <p><strong>Net Profit: LKR ${data.profit?.toFixed(2) || '0.00'}</strong></p>
        </div>
        <button onclick="printReport()">Print Report</button>
    `;
}

async function loadInventoryValuation() {
    const res = await fetch('/api/reports/inventory-valuation');
    const data = await res.json();
    document.getElementById('report-content').innerHTML = `
        <div id="print-area">
            <h3>Inventory Valuation</h3>
            <p>Total Valuation (at Cost): <strong>LKR ${data.total_valuation?.toFixed(2) || '0.00'}</strong></p>
        </div>
        <button onclick="printReport()">Print Report</button>
    `;
}

function printReport() {
    const content = document.getElementById('report-content').cloneNode(true);
    // Remove buttons from cloned content
    content.querySelectorAll('button').forEach(b => b.remove());

    const container = document.getElementById('receipt-container');
    container.innerHTML = `
        <div style="text-align:center;">
            <h3>SHOP REPORT</h3>
            <p>${new Date().toLocaleString()}</p>
            <hr>
        </div>
        ${content.innerHTML}
    `;
    window.print();
}

function downloadBackup() {
    window.location.href = '/api/backup';
}
