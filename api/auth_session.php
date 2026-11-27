<?php
require __DIR__ . '/config.php';
$u = current_user();
respond(['ok'=>true,'user'=>$u]);
