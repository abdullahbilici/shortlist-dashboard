-- Default rooms and essentials. Only runs into an empty database.
INSERT INTO rooms (id, name, icon, sort, created_at) SELECT * FROM (VALUES
  ('room-salon', 'Salon', 'sofa', 0, 1765238400000),
  ('room-mutfak', 'Mutfak', 'cooking-pot', 1, 1765238400000),
  ('room-yemek', 'Yemek Alanı', 'utensils', 2, 1765238400000),
  ('room-yatak', 'Yatak Odası', 'bed', 3, 1765238400000),
  ('room-banyo', 'Banyo', 'bath', 4, 1765238400000),
  ('room-antre', 'Antre', 'door', 5, 1765238400000),
  ('room-calisma', 'Çalışma Odası', 'desk', 6, 1765238400000),
  ('room-camasir', 'Çamaşır & Temizlik', 'laundry', 7, 1765238400000),
  ('room-balkon', 'Balkon', 'plant', 8, 1765238400000)
) WHERE NOT EXISTS (SELECT 1 FROM rooms);

INSERT INTO needs (id, room_id, title, created_at, updated_at) SELECT * FROM (VALUES
  ('need-001', 'room-salon', 'Koltuk takımı', 1765238400001, 1765238400001),
  ('need-002', 'room-salon', 'Orta sehpa', 1765238400002, 1765238400002),
  ('need-003', 'room-salon', 'Yan sehpa', 1765238400003, 1765238400003),
  ('need-004', 'room-salon', 'TV ünitesi', 1765238400004, 1765238400004),
  ('need-005', 'room-salon', 'Televizyon', 1765238400005, 1765238400005),
  ('need-006', 'room-salon', 'Halı', 1765238400006, 1765238400006),
  ('need-007', 'room-salon', 'Perde', 1765238400007, 1765238400007),
  ('need-008', 'room-salon', 'Lambader', 1765238400008, 1765238400008),
  ('need-009', 'room-salon', 'Avize / tavan lambası', 1765238400009, 1765238400009),
  ('need-010', 'room-salon', 'Kitaplık', 1765238400010, 1765238400010),
  ('need-011', 'room-salon', 'Kırlent ve battaniye', 1765238400011, 1765238400011),
  ('need-012', 'room-salon', 'Duvar dekoru', 1765238400012, 1765238400012)
) WHERE EXISTS (SELECT 1 FROM rooms WHERE id = 'room-salon') AND NOT EXISTS (SELECT 1 FROM needs WHERE room_id = 'room-salon');

INSERT INTO needs (id, room_id, title, created_at, updated_at) SELECT * FROM (VALUES
  ('need-013', 'room-mutfak', 'Buzdolabı', 1765238400013, 1765238400013),
  ('need-014', 'room-mutfak', 'Bulaşık makinesi', 1765238400014, 1765238400014),
  ('need-015', 'room-mutfak', 'Fırın ve ocak', 1765238400015, 1765238400015),
  ('need-016', 'room-mutfak', 'Davlumbaz', 1765238400016, 1765238400016),
  ('need-017', 'room-mutfak', 'Mikrodalga', 1765238400017, 1765238400017),
  ('need-018', 'room-mutfak', 'Çay makinesi', 1765238400018, 1765238400018),
  ('need-019', 'room-mutfak', 'Kahve makinesi', 1765238400019, 1765238400019),
  ('need-020', 'room-mutfak', 'Su ısıtıcı', 1765238400020, 1765238400020),
  ('need-021', 'room-mutfak', 'Tost makinesi', 1765238400021, 1765238400021),
  ('need-022', 'room-mutfak', 'Blender / doğrayıcı', 1765238400022, 1765238400022),
  ('need-023', 'room-mutfak', 'Tencere seti', 1765238400023, 1765238400023),
  ('need-024', 'room-mutfak', 'Tava seti', 1765238400024, 1765238400024),
  ('need-025', 'room-mutfak', 'Tabak takımı', 1765238400025, 1765238400025),
  ('need-026', 'room-mutfak', 'Bardak takımı', 1765238400026, 1765238400026),
  ('need-027', 'room-mutfak', 'Çatal bıçak takımı', 1765238400027, 1765238400027),
  ('need-028', 'room-mutfak', 'Kesme tahtası ve bıçak seti', 1765238400028, 1765238400028),
  ('need-029', 'room-mutfak', 'Saklama kapları', 1765238400029, 1765238400029),
  ('need-030', 'room-mutfak', 'Baharatlık', 1765238400030, 1765238400030),
  ('need-031', 'room-mutfak', 'Çöp kovası', 1765238400031, 1765238400031),
  ('need-032', 'room-mutfak', 'Mutfak tekstili', 1765238400032, 1765238400032)
) WHERE EXISTS (SELECT 1 FROM rooms WHERE id = 'room-mutfak') AND NOT EXISTS (SELECT 1 FROM needs WHERE room_id = 'room-mutfak');

INSERT INTO needs (id, room_id, title, created_at, updated_at) SELECT * FROM (VALUES
  ('need-033', 'room-yemek', 'Yemek masası', 1765238400033, 1765238400033),
  ('need-034', 'room-yemek', 'Sandalyeler', 1765238400034, 1765238400034),
  ('need-035', 'room-yemek', 'Büfe / konsol', 1765238400035, 1765238400035),
  ('need-036', 'room-yemek', 'Masa örtüsü ve runner', 1765238400036, 1765238400036),
  ('need-037', 'room-yemek', 'Servis takımı', 1765238400037, 1765238400037),
  ('need-038', 'room-yemek', 'Sarkıt lamba', 1765238400038, 1765238400038)
) WHERE EXISTS (SELECT 1 FROM rooms WHERE id = 'room-yemek') AND NOT EXISTS (SELECT 1 FROM needs WHERE room_id = 'room-yemek');

INSERT INTO needs (id, room_id, title, created_at, updated_at) SELECT * FROM (VALUES
  ('need-039', 'room-yatak', 'Yatak', 1765238400039, 1765238400039),
  ('need-040', 'room-yatak', 'Baza / karyola', 1765238400040, 1765238400040),
  ('need-041', 'room-yatak', 'Yatak başlığı', 1765238400041, 1765238400041),
  ('need-042', 'room-yatak', 'Komodin', 1765238400042, 1765238400042),
  ('need-043', 'room-yatak', 'Gardırop', 1765238400043, 1765238400043),
  ('need-044', 'room-yatak', 'Şifonyer', 1765238400044, 1765238400044),
  ('need-045', 'room-yatak', 'Nevresim takımı', 1765238400045, 1765238400045),
  ('need-046', 'room-yatak', 'Yorgan', 1765238400046, 1765238400046),
  ('need-047', 'room-yatak', 'Yastık', 1765238400047, 1765238400047),
  ('need-048', 'room-yatak', 'Alez', 1765238400048, 1765238400048),
  ('need-049', 'room-yatak', 'Perde', 1765238400049, 1765238400049),
  ('need-050', 'room-yatak', 'Halı', 1765238400050, 1765238400050),
  ('need-051', 'room-yatak', 'Boy aynası', 1765238400051, 1765238400051),
  ('need-052', 'room-yatak', 'Gece lambası', 1765238400052, 1765238400052)
) WHERE EXISTS (SELECT 1 FROM rooms WHERE id = 'room-yatak') AND NOT EXISTS (SELECT 1 FROM needs WHERE room_id = 'room-yatak');

INSERT INTO needs (id, room_id, title, created_at, updated_at) SELECT * FROM (VALUES
  ('need-053', 'room-banyo', 'Havlu seti', 1765238400053, 1765238400053),
  ('need-054', 'room-banyo', 'Bornoz', 1765238400054, 1765238400054),
  ('need-055', 'room-banyo', 'Banyo paspası', 1765238400055, 1765238400055),
  ('need-056', 'room-banyo', 'Banyo dolabı / düzenleyici', 1765238400056, 1765238400056),
  ('need-057', 'room-banyo', 'Ayna dolabı', 1765238400057, 1765238400057),
  ('need-058', 'room-banyo', 'Sabunluk ve aksesuar seti', 1765238400058, 1765238400058),
  ('need-059', 'room-banyo', 'Kirli sepeti', 1765238400059, 1765238400059),
  ('need-060', 'room-banyo', 'Çöp kovası', 1765238400060, 1765238400060),
  ('need-061', 'room-banyo', 'Tartı', 1765238400061, 1765238400061)
) WHERE EXISTS (SELECT 1 FROM rooms WHERE id = 'room-banyo') AND NOT EXISTS (SELECT 1 FROM needs WHERE room_id = 'room-banyo');

INSERT INTO needs (id, room_id, title, created_at, updated_at) SELECT * FROM (VALUES
  ('need-062', 'room-antre', 'Ayakkabılık', 1765238400062, 1765238400062),
  ('need-063', 'room-antre', 'Portmanto / askılık', 1765238400063, 1765238400063),
  ('need-064', 'room-antre', 'Boy aynası', 1765238400064, 1765238400064),
  ('need-065', 'room-antre', 'Kapı paspası', 1765238400065, 1765238400065),
  ('need-066', 'room-antre', 'Anahtarlık', 1765238400066, 1765238400066)
) WHERE EXISTS (SELECT 1 FROM rooms WHERE id = 'room-antre') AND NOT EXISTS (SELECT 1 FROM needs WHERE room_id = 'room-antre');

INSERT INTO needs (id, room_id, title, created_at, updated_at) SELECT * FROM (VALUES
  ('need-067', 'room-calisma', 'Çalışma masası', 1765238400067, 1765238400067),
  ('need-068', 'room-calisma', 'Ofis sandalyesi', 1765238400068, 1765238400068),
  ('need-069', 'room-calisma', 'Kitaplık / raf', 1765238400069, 1765238400069),
  ('need-070', 'room-calisma', 'Masa lambası', 1765238400070, 1765238400070),
  ('need-071', 'room-calisma', 'Monitör', 1765238400071, 1765238400071),
  ('need-072', 'room-calisma', 'Kablo düzenleyici', 1765238400072, 1765238400072)
) WHERE EXISTS (SELECT 1 FROM rooms WHERE id = 'room-calisma') AND NOT EXISTS (SELECT 1 FROM needs WHERE room_id = 'room-calisma');

INSERT INTO needs (id, room_id, title, created_at, updated_at) SELECT * FROM (VALUES
  ('need-073', 'room-camasir', 'Çamaşır makinesi', 1765238400073, 1765238400073),
  ('need-074', 'room-camasir', 'Kurutma makinesi', 1765238400074, 1765238400074),
  ('need-075', 'room-camasir', 'Süpürge', 1765238400075, 1765238400075),
  ('need-076', 'room-camasir', 'Ütü', 1765238400076, 1765238400076),
  ('need-077', 'room-camasir', 'Ütü masası', 1765238400077, 1765238400077),
  ('need-078', 'room-camasir', 'Çamaşır kurutmalık', 1765238400078, 1765238400078),
  ('need-079', 'room-camasir', 'Temizlik seti', 1765238400079, 1765238400079),
  ('need-080', 'room-camasir', 'Kova ve mop', 1765238400080, 1765238400080)
) WHERE EXISTS (SELECT 1 FROM rooms WHERE id = 'room-camasir') AND NOT EXISTS (SELECT 1 FROM needs WHERE room_id = 'room-camasir');

INSERT INTO needs (id, room_id, title, created_at, updated_at) SELECT * FROM (VALUES
  ('need-081', 'room-balkon', 'Balkon masası ve sandalye', 1765238400081, 1765238400081),
  ('need-082', 'room-balkon', 'Saksılar ve bitkiler', 1765238400082, 1765238400082),
  ('need-083', 'room-balkon', 'Dış mekan aydınlatma', 1765238400083, 1765238400083),
  ('need-084', 'room-balkon', 'Balkon halısı', 1765238400084, 1765238400084)
) WHERE EXISTS (SELECT 1 FROM rooms WHERE id = 'room-balkon') AND NOT EXISTS (SELECT 1 FROM needs WHERE room_id = 'room-balkon');
