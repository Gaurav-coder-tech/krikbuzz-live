// Run only from a trusted shell on the host with access to the database.
const db = new (require('node:sqlite').DatabaseSync)(process.env.DB_PATH || 'match.db')
const email = process.argv[2]?.trim().toLowerCase()
if (!email) throw Error('Supply the email of your verified local test account')
const result = db.prepare("UPDATE users SET role='admin' WHERE email=?").run(email)
if (!result.changes) throw Error('Account not found')
console.log('Admin role granted')
