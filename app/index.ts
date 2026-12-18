/**
 * Titik masuk aplikasi. Tugas latar backup malam didefinisikan lebih dulu (Log Q-420): Android bisa menjalankan JavaScript
 * aplikasi tanpa layar untuk tugas latar, dan saat itu hanya file ini yang dimuat (halaman Expo Router tidak), jadi
 * definisinya wajib dimuat di sini. Urutan impor = urutan dimuat: tugas latar dulu, lalu Expo Router seperti biasa.
 */
import '@/system/evening-backup-task';
import 'expo-router/entry';
