// routes/analytics.js
const express  = require('express');
const mongoose = require('mongoose');
const Order    = require('../models/Order');
const MenuItem = require('../models/MenuItem');

const router = express.Router();

// ── GET /analytics/total-spent/:studentId ─────────────────────────────────────
// Total amount spent by a student across all their orders
router.get('/total-spent/:studentId', async (req, res) => {
  try {
    const { studentId } = req.params;

    // Validate ObjectId format
    if (!mongoose.Types.ObjectId.isValid(studentId)) {
      return res.status(400).json({ error: 'Invalid student ID' });
    }

    const result = await Order.aggregate([
      // Only include orders belonging to this student
      { $match: { student: new mongoose.Types.ObjectId(studentId) } },

      // Sum up totalPrice across all matched orders
      {
        $group: {
          _id: '$student',
          totalSpent: { $sum: '$totalPrice' },
        },
      },
    ]);

    const totalSpent = result.length > 0 ? result[0].totalSpent : 0;

    res.json({ studentId, totalSpent });
  } catch (err) {
    console.error('Error in total-spent aggregation:', err.message);
    res.status(500).json({ error: 'Server error' });
  }
});

// ── GET /analytics/top-menu-items?limit=5 ────────────────────────────────────
// Most popular menu items ranked by total quantity ordered
router.get('/top-menu-items', async (req, res) => {
  try {
    const limit = Math.max(1, parseInt(req.query.limit) || 5);

    const results = await Order.aggregate([
      // Flatten the items array so each document = one line item
      { $unwind: '$items' },

      // Group by menuItem and sum quantities
      {
        $group: {
          _id: '$items.menuItem',
          totalQuantity: { $sum: '$items.quantity' },
        },
      },

      // Most ordered first
      { $sort: { totalQuantity: -1 } },

      { $limit: limit },
    ]);

    // Populate menuItem details from the MenuItem collection
    const populated = await Promise.all(
      results.map(async (r) => {
        const menuItem = await MenuItem.findById(r._id).lean();
        return {
          menuItem,
          totalQuantity: r.totalQuantity,
        };
      })
    );

    res.json(populated);
  } catch (err) {
    console.error('Error in top-menu-items aggregation:', err.message);
    res.status(500).json({ error: 'Server error' });
  }
});

// ── GET /analytics/daily-orders ───────────────────────────────────────────────
// Number of orders placed on each day (YYYY-MM-DD), sorted oldest → newest
router.get('/daily-orders', async (req, res) => {
  try {
    const results = await Order.aggregate([
      {
        $group: {
          // Format createdAt as a YYYY-MM-DD string for grouping
          _id: {
            $dateToString: { format: '%Y-%m-%d', date: '$createdAt' },
          },
          orderCount: { $sum: 1 },
        },
      },

      // Oldest date first
      { $sort: { _id: 1 } },
    ]);

    // Rename _id → date for a cleaner response
    const formatted = results.map((r) => ({
      date: r._id,
      orderCount: r.orderCount,
    }));

    res.json(formatted);
  } catch (err) {
    console.error('Error in daily-orders aggregation:', err.message);
    res.status(500).json({ error: 'Server error' });
  }
});

module.exports = router;
