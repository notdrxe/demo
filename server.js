const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const path = require('path');
const { initDatabase, getDb, saveDatabase } = require('./database');

const app = express();
const PORT = 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

app.get('/', (req, res) => {
  res.redirect('/login.html');
});

// Регистрация
app.post('/api/register', async (req, res) => {
  try {
    const { login, password, full_name, birth_date, phone, email } = req.body;
    const db = getDb();

    // Проверки
    if (!login || !password || !full_name || !birth_date || !phone || !email) {
      return res.json({ success: false, message: 'Все поля обязательны для заполнения' });
    }

    if (!/^[a-zA-Z0-9]{6,}$/.test(login)) {
      return res.json({ success: false, message: 'Логин должен содержать латинские буквы и цифры, минимум 6 символов' });
    }

    if (password.length < 8) {
      return res.json({ success: false, message: 'Пароль должен быть минимум 8 символов' });
    }

    // Проверка уникальности логина
    const existing = db.exec(`SELECT id FROM users WHERE login = '${login.replace(/'/g, "''")}'`);
    if (existing.length > 0 && existing[0].values.length > 0) {
      return res.json({ success: false, message: 'Пользователь с таким логином уже существует' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const escapedLogin = login.replace(/'/g, "''");
    const escapedName = full_name.replace(/'/g, "''");
    const escapedPhone = phone.replace(/'/g, "''");
    const escapedEmail = email.replace(/'/g, "''");

    db.run(`INSERT INTO users (login, password, full_name, birth_date, phone, email) VALUES ('${escapedLogin}', '${hashedPassword}', '${escapedName}', '${birth_date}', '${escapedPhone}', '${escapedEmail}')`);
    saveDatabase();

    res.json({ success: true, message: 'Регистрация успешна' });
  } catch (err) {
    console.error(err);
    res.json({ success: false, message: 'Ошибка сервера' });
  }
});

// Авторизация
app.post('/api/login', async (req, res) => {
  try {
    const { login, password } = req.body;
    const db = getDb();

    if (!login || !password) {
      return res.json({ success: false, message: 'Введите логин и пароль' });
    }

    const escapedLogin = login.replace(/'/g, "''");
    const result = db.exec(`SELECT * FROM users WHERE login = '${escapedLogin}'`);

    if (result.length === 0 || result[0].values.length === 0) {
      return res.json({ success: false, message: 'Неверный логин или пароль' });
    }

    const user = result[0].values[0];
    const userData = {
      id: user[0],
      login: user[1],
      password: user[2],
      full_name: user[3],
      role: user[7]
    };

    const validPassword = await bcrypt.compare(password, userData.password);
    if (!validPassword) {
      return res.json({ success: false, message: 'Неверный логин или пароль' });
    }

    res.json({
      success: true,
      user: {
        id: userData.id,
        login: userData.login,
        full_name: userData.full_name,
        role: userData.role
      }
    });
  } catch (err) {
    console.error(err);
    res.json({ success: false, message: 'Ошибка сервера' });
  }
});

// Получить заявки пользователя
app.get('/api/applications/:userId', (req, res) => {
  try {
    const db = getDb();
    const userId = parseInt(req.params.userId);
    const result = db.exec(`SELECT * FROM applications WHERE user_id = ${userId} ORDER BY created_at DESC`);

    const applications = [];
    if (result.length > 0) {
      const columns = result[0].columns;
      result[0].values.forEach(row => {
        const obj = {};
        columns.forEach((col, idx) => { obj[col] = row[idx]; });
        applications.push(obj);
      });
    }

    res.json(applications);
  } catch (err) {
    console.error(err);
    res.json([]);
  }
});

// Создать заявку
app.post('/api/applications', (req, res) => {
  try {
    const { user_id, transport_type, start_date, payment_method } = req.body;
    const db = getDb();

    if (!user_id || !transport_type || !start_date || !payment_method) {
      return res.json({ success: false, message: 'Все поля обязательны' });
    }

    const escapedTransport = transport_type.replace(/'/g, "''");
    const escapedPayment = payment_method.replace(/'/g, "''");

    db.run(`INSERT INTO applications (user_id, transport_type, start_date, payment_method, status) VALUES (${user_id}, '${escapedTransport}', '${start_date}', '${escapedPayment}', 'Новая')`);
    saveDatabase();

    res.json({ success: true, message: 'Заявка успешно создана' });
  } catch (err) {
    console.error(err);
    res.json({ success: false, message: 'Ошибка сервера' });
  }
});

// Админ: получить все заявки
app.get('/api/admin/applications', (req, res) => {
  try {
    const db = getDb();
    const { status, sort, page } = req.query;
    const pageNum = parseInt(page) || 1;
    const limit = 10;
    const offset = (pageNum - 1) * limit;

    let whereClause = '';
    if (status && status !== 'all') {
      const escapedStatus = status.replace(/'/g, "''");
      whereClause = `WHERE a.status = '${escapedStatus}'`;
    }

    let orderClause = 'ORDER BY a.created_at DESC';
    if (sort === 'date_asc') orderClause = 'ORDER BY a.created_at ASC';
    if (sort === 'date_desc') orderClause = 'ORDER BY a.created_at DESC';

    const countResult = db.exec(`SELECT COUNT(*) as total FROM applications a ${whereClause}`);
    const total = countResult[0].values[0][0];

    const result = db.exec(`
      SELECT a.*, u.full_name, u.login, u.email 
      FROM applications a 
      JOIN users u ON a.user_id = u.id 
      ${whereClause} 
      ${orderClause} 
      LIMIT ${limit} OFFSET ${offset}
    `);

    const applications = [];
    if (result.length > 0) {
      const columns = result[0].columns;
      result[0].values.forEach(row => {
        const obj = {};
        columns.forEach((col, idx) => { obj[col] = row[idx]; });
        applications.push(obj);
      });
    }

    res.json({ applications, total, page: pageNum, totalPages: Math.ceil(total / limit) });
  } catch (err) {
    console.error(err);
    res.json({ applications: [], total: 0, page: 1, totalPages: 0 });
  }
});

// Админ: изменить статус заявки
app.put('/api/admin/applications/:id/status', (req, res) => {
  try {
    const db = getDb();
    const id = parseInt(req.params.id);
    const { status } = req.body;

    if (!['Новая', 'Идет обучение', 'Обучение завершено'].includes(status)) {
      return res.json({ success: false, message: 'Некорректный статус' });
    }

    const escapedStatus = status.replace(/'/g, "''");
    db.run(`UPDATE applications SET status = '${escapedStatus}' WHERE id = ${id}`);
    saveDatabase();

    res.json({ success: true, message: 'Статус обновлён' });
  } catch (err) {
    console.error(err);
    res.json({ success: false, message: 'Ошибка сервера' });
  }
});

// Админ: аутентификация
app.post('/api/admin/login', (req, res) => {
  const { login, password } = req.body;
  if (login === 'Admin26' && password === 'Demo20') {
    res.json({ success: true });
  } else {
    res.json({ success: false, message: 'Неверный логин или пароль администратора' });
  }
});

// Добавить отзыв
app.post('/api/reviews', (req, res) => {
  try {
    const { user_id, application_id, review_text } = req.body;
    const db = getDb();

    if (!user_id || !application_id || !review_text) {
      return res.json({ success: false, message: 'Все поля обязательны' });
    }

    // Проверяем, что заявка завершена
    const appResult = db.exec(`SELECT status FROM applications WHERE id = ${application_id} AND user_id = ${user_id}`);
    if (appResult.length === 0 || appResult[0].values.length === 0) {
      return res.json({ success: false, message: 'Заявка не найдена' });
    }

    const status = appResult[0].values[0][0];
    if (status !== 'Обучение завершено') {
      return res.json({ success: false, message: 'Отзыв можно оставить только после завершения обучения' });
    }

    // Проверяем, нет ли уже отзыва
    const existingReview = db.exec(`SELECT id FROM reviews WHERE application_id = ${application_id}`);
    if (existingReview.length > 0 && existingReview[0].values.length > 0) {
      return res.json({ success: false, message: 'Отзыв уже оставлен' });
    }

    const escapedText = review_text.replace(/'/g, "''");
    db.run(`INSERT INTO reviews (user_id, application_id, review_text) VALUES (${user_id}, ${application_id}, '${escapedText}')`);
    saveDatabase();

    res.json({ success: true, message: 'Отзыв добавлен' });
  } catch (err) {
    console.error(err);
    res.json({ success: false, message: 'Ошибка сервера' });
  }
});

// Получить отзывы пользователя
app.get('/api/reviews/:userId', (req, res) => {
  try {
    const db = getDb();
    const userId = parseInt(req.params.userId);
    const result = db.exec(`SELECT r.*, a.transport_type FROM reviews r JOIN applications a ON r.application_id = a.id WHERE r.user_id = ${userId} ORDER BY r.created_at DESC`);

    const reviews = [];
    if (result.length > 0) {
      const columns = result[0].columns;
      result[0].values.forEach(row => {
        const obj = {};
        columns.forEach((col, idx) => { obj[col] = row[idx]; });
        reviews.push(obj);
      });
    }

    res.json(reviews);
  } catch (err) {
    console.error(err);
    res.json([]);
  }
});

// Пользователи (для админа, список)
app.get('/api/users', (req, res) => {
  try {
    const db = getDb();
    const result = db.exec(`SELECT id, login, full_name FROM users`);
    const users = [];
    if (result.length > 0) {
      const columns = result[0].columns;
      result[0].values.forEach(row => {
        const obj = {};
        columns.forEach((col, idx) => { obj[col] = row[idx]; });
        users.push(obj);
      });
    }
    res.json(users);
  } catch (err) {
    res.json([]);
  }
});

// Запуск сервера
async function start() {
  await initDatabase();
  app.listen(PORT, () => {
    console.log(`Сервер запущен на http://localhost:${PORT}`);
  });
}

start();