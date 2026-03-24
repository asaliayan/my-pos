const db = require('../server/db');

const categories = ['Electronics', 'Groceries', 'Beverages'];
const products = [
    { name: 'Coca Cola 500ml', category_id: 3, barcode: '5449000000996', selling_price: 150, cost_price: 120, stock_quantity: 50, low_stock_threshold: 10 },
    { name: 'Bread', category_id: 2, barcode: '100001', selling_price: 180, cost_price: 150, stock_quantity: 20, low_stock_threshold: 5 },
    { name: 'Samsung Galaxy S21', category_id: 1, barcode: '8806090887444', selling_price: 150000, cost_price: 130000, stock_quantity: 5, low_stock_threshold: 2 },
    { name: 'Milk 1L', category_id: 3, barcode: '100002', selling_price: 250, cost_price: 210, stock_quantity: 15, low_stock_threshold: 5 },
    { name: 'Biscuits', category_id: 2, barcode: '100003', selling_price: 100, cost_price: 80, stock_quantity: 40, low_stock_threshold: 10 },
    { name: 'LED Bulb 9W', category_id: 1, barcode: '100004', selling_price: 450, cost_price: 350, stock_quantity: 30, low_stock_threshold: 5 },
    { name: 'Sugar 1kg', category_id: 2, barcode: '100005', selling_price: 240, cost_price: 210, stock_quantity: 100, low_stock_threshold: 20 },
    { name: 'Mineral Water 1.5L', category_id: 3, barcode: '100006', selling_price: 90, cost_price: 70, stock_quantity: 60, low_stock_threshold: 15 }
];

db.serialize(() => {
    // Clear existing data (optional, but good for a clean seed)
    db.run('DELETE FROM sale_items');
    db.run('DELETE FROM sales');
    db.run('DELETE FROM products');
    db.run('DELETE FROM categories');
    db.run('DELETE FROM sqlite_sequence WHERE name IN ("products", "categories", "sales", "sale_items")');

    const catStmt = db.prepare('INSERT INTO categories (name) VALUES (?)');
    categories.forEach(cat => catStmt.run(cat));
    catStmt.finalize();

    const prodStmt = db.prepare(`
        INSERT INTO products (name, category_id, barcode, selling_price, cost_price, stock_quantity, low_stock_threshold)
        VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    products.forEach(p => {
        prodStmt.run(p.name, p.category_id, p.barcode, p.selling_price, p.cost_price, p.stock_quantity, p.low_stock_threshold);
    });
    prodStmt.finalize();

    console.log('Database seeded successfully');
    db.close();
});
