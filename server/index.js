const express = require('express');
const bodyParser = require('body-parser');
const cors = require('cors');
const path = require('path');
const db = require('./db');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(bodyParser.json());
app.use(express.static(path.join(__dirname, '../client')));

// --- Categories API ---
app.get('/api/categories', (req, res) => {
    db.all('SELECT * FROM categories', [], (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(rows);
    });
});

app.post('/api/categories', (req, res) => {
    const { name } = req.body;
    if (!name) return res.status(400).json({ error: 'Name is required' });

    db.run('INSERT INTO categories (name) VALUES (?)', [name], function(err) {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ id: this.lastID, name });
    });
});

// --- Products API ---
app.get('/api/products', (req, res) => {
    const query = `
        SELECT p.*, c.name as category_name
        FROM products p
        LEFT JOIN categories c ON p.category_id = c.id
    `;
    db.all(query, [], (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(rows);
    });
});

app.get('/api/products/search', (req, res) => {
    const { q } = req.query;
    if (!q) return res.json([]);
    const query = `
        SELECT p.*, c.name as category_name
        FROM products p
        LEFT JOIN categories c ON p.category_id = c.id
        WHERE p.name LIKE ? OR p.barcode = ?
    `;
    db.all(query, [`%${q}%`, q], (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(rows);
    });
});

app.post('/api/products', (req, res) => {
    const { name, category_id, barcode, selling_price, cost_price, stock_quantity, low_stock_threshold } = req.body;

    if (!name || selling_price === undefined || cost_price === undefined) {
        return res.status(400).json({ error: 'Missing required fields: name, selling_price, cost_price' });
    }

    const finalBarcode = barcode || 'INT' + Date.now();
    const query = `INSERT INTO products (name, category_id, barcode, selling_price, cost_price, stock_quantity, low_stock_threshold)
                   VALUES (?, ?, ?, ?, ?, ?, ?)`;
    db.run(query, [
        name,
        category_id || null,
        finalBarcode,
        selling_price,
        cost_price,
        stock_quantity || 0,
        low_stock_threshold || 5
    ], function(err) {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ id: this.lastID, barcode: finalBarcode });
    });
});

app.put('/api/products/:id', (req, res) => {
    const { name, category_id, barcode, selling_price, cost_price, stock_quantity, low_stock_threshold } = req.body;
    if (!name || selling_price === undefined || cost_price === undefined) {
        return res.status(400).json({ error: 'Missing required fields' });
    }

    const query = `UPDATE products SET name=?, category_id=?, barcode=?, selling_price=?, cost_price=?, stock_quantity=?, low_stock_threshold=? WHERE id=?`;
    db.run(query, [name, category_id || null, barcode, selling_price, cost_price, stock_quantity, low_stock_threshold, req.params.id], function(err) {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ updated: this.changes });
    });
});

app.delete('/api/products/:id', (req, res) => {
    db.run('DELETE FROM products WHERE id = ?', [req.params.id], function(err) {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ deleted: this.changes });
    });
});

// --- Inventory API ---
app.post('/api/inventory/add-stock', (req, res) => {
    const { product_id, quantity } = req.body;
    if (!product_id || quantity === undefined) return res.status(400).json({ error: 'Missing product_id or quantity' });

    db.run('UPDATE products SET stock_quantity = stock_quantity + ? WHERE id = ?', [quantity, product_id], function(err) {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ updated: this.changes });
    });
});

// --- Sales API ---
app.post('/api/sales', (req, res) => {
    const { total_amount, discount_amount, final_amount, payment_method, items } = req.body;

    if (!items || !items.length || final_amount === undefined || !payment_method) {
        return res.status(400).json({ error: 'Invalid sale data' });
    }

    db.serialize(() => {
        db.run('BEGIN TRANSACTION');

        const saleQuery = `INSERT INTO sales (total_amount, discount_amount, final_amount, payment_method) VALUES (?, ?, ?, ?)`;
        db.run(saleQuery, [total_amount, discount_amount || 0, final_amount, payment_method], function(err) {
            if (err) {
                db.run('ROLLBACK');
                return res.status(500).json({ error: err.message });
            }
            const saleId = this.lastID;
            const itemQuery = `INSERT INTO sale_items (sale_id, product_id, quantity, unit_price, discount_amount, total_price, cost_price) VALUES (?, ?, ?, ?, ?, ?, ?)`;

            let completed = 0;
            let errorOccurred = false;

            items.forEach(item => {
                if (errorOccurred) return;

                db.run(itemQuery, [
                    saleId,
                    item.product_id,
                    item.quantity,
                    item.unit_price,
                    item.discount_amount || 0,
                    item.total_price,
                    item.cost_price
                ], (err) => {
                    if (err && !errorOccurred) {
                        errorOccurred = true;
                        db.run('ROLLBACK');
                        return res.status(500).json({ error: err.message });
                    }

                    // Update stock
                    db.run('UPDATE products SET stock_quantity = stock_quantity - ? WHERE id = ?', [item.quantity, item.product_id], (err) => {
                        if (err && !errorOccurred) {
                            errorOccurred = true;
                            db.run('ROLLBACK');
                            return res.status(500).json({ error: err.message });
                        }

                        completed++;
                        if (completed === items.length && !errorOccurred) {
                            db.run('COMMIT');
                            res.json({ sale_id: saleId });
                        }
                    });
                });
            });
        });
    });
});

// --- Reports API ---
app.get('/api/reports/daily', (req, res) => {
    const query = `SELECT * FROM sales WHERE DATE(timestamp) = DATE('now', 'localtime')`;
    db.all(query, [], (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(rows);
    });
});

app.get('/api/reports/monthly', (req, res) => {
    const query = `SELECT * FROM sales WHERE STRFTIME('%m-%Y', timestamp) = STRFTIME('%m-%Y', 'now', 'localtime')`;
    db.all(query, [], (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(rows);
    });
});

app.get('/api/reports/profit-loss', (req, res) => {
    const query = `
        SELECT
            SUM(si.total_price) as total_items_revenue,
            SUM(si.cost_price * si.quantity) as total_cost,
            s.discount_amount as sale_discount,
            s.final_amount
        FROM sale_items si
        JOIN sales s ON si.sale_id = s.id
        WHERE DATE(s.timestamp) = DATE('now', 'localtime')
        GROUP BY s.id
    `;
    db.all(query, [], (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });

        let total_revenue = 0;
        let total_cost = 0;
        rows.forEach(row => {
            total_revenue += row.final_amount;
            total_cost += row.total_cost;
        });

        res.json({
            total_revenue,
            total_cost,
            profit: total_revenue - total_cost
        });
    });
});

app.get('/api/reports/inventory-valuation', (req, res) => {
    const query = `SELECT SUM(stock_quantity * cost_price) as total_valuation FROM products`;
    db.get(query, [], (err, row) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(row || { total_valuation: 0 });
    });
});

app.get('/api/backup', (req, res) => {
    const dbSource = path.join(__dirname, '../database/pos.db');
    res.download(dbSource, 'pos_backup.db');
});

app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
});
