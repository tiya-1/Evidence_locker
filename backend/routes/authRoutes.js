const express = require("express");
const router = express.Router();
const auth = require("../controllers/authController");
const { signup, login } = require("../controllers/authController");

// Support both /signup and /register for compatibility
router.post("/signup", auth.signup);
router.post("/register", auth.signup);  // Lawyer registration alias
router.post("/login", auth.login);

module.exports = router;