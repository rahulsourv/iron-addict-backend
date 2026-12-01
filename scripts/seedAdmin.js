import { stdin, stdout } from 'node:process';
import { createInterface } from 'node:readline/promises';
import { closeDB, connectDB } from '../config/db.js';
import { loadEnv } from '../config/env.js';
import User from '../models/User.js';
import { ensureIndexes } from '../utils/ensureIndexes.js';
import { hashPassword } from '../utils/passwordUtils.js';
import { seedBody } from '../validations/authValidation.js';

// Asks in the terminal for anything not given through ADMIN_* variables.
// Password input is not echoed.
async function ask(question, { hidden = false } = {}) {
  const rl = createInterface({ input: stdin, output: stdout, terminal: true });
  if (hidden) {
    rl._writeToOutput = (text) => {
      if (text.startsWith(question)) stdout.write(text);
      else if (/\r|\n/.test(text)) stdout.write('\n');
    };
  }
  try {
    return (await rl.question(question)).trim();
  } finally {
    rl.close();
  }
}

async function readInput() {
  const interactive = stdin.isTTY;
  const name =
    process.env.ADMIN_NAME ?? (interactive ? await ask('Admin name: ') : '');
  const email =
    process.env.ADMIN_EMAIL ?? (interactive ? await ask('Admin email: ') : '');
  let password = process.env.ADMIN_PASSWORD;
  if (password === undefined && interactive) {
    password = await ask('Password (12+ characters): ', { hidden: true });
    const again = await ask('Repeat password: ', { hidden: true });
    if (password !== again) {
      console.error('Passwords do not match. Nothing was created.');
      return null;
    }
  }
  return { name, email, password };
}

try {
  const config = loadEnv();
  const input = await readInput();
  const result = input ? seedBody.safeParse(input) : null;
  if (!result?.success) {
    if (input) {
      console.error(
        'Enter a name, a valid email and a password of 12–72 characters.',
      );
    }
    process.exitCode = 1;
  } else {
    const { name, email, password } = result.data;
    await connectDB(config.MONGODB_URI);
    await ensureIndexes(User);
    if (await User.exists({ email })) {
      console.info(
        'An account with that email already exists. No changes made.',
      );
    } else {
      await User.create({
        name,
        email,
        password: await hashPassword(password, config.BCRYPT_SALT_ROUNDS),
        role: 'SUPER_ADMIN',
      });
      console.info(`Admin account created for ${email}. You can log in now.`);
    }
  }
} catch (error) {
  if (error?.code === 11000) {
    console.info('An account with that email already exists. No changes made.');
  } else {
    console.error(
      'Administrator setup failed. Check MongoDB connectivity and environment configuration.',
    );
    process.exitCode = 1;
  }
} finally {
  await closeDB();
}
