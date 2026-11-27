<?php
require __DIR__ . '/config.php';
session_destroy();
respond(['ok'=>true]);
