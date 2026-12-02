# Barrowblade VFX Silhouette Registry

Every VFX effect in `src/data/vfx.ts` MUST have a unique `silhouetteId` and a distinct 3D geometric topology (Law 3: Anti-"spinning circle" topology diversity). No two effects may share a silhouette id.

## Active Effects (Phase 6A + 6B)

| Effect ID | Category | Silhouette ID | 3D Geometry & Motion Grammar |
| :--- | :--- | :--- | :--- |
| `impact_light` | impacts | `impact_light_dart_sparks` | Compact directional dart shards along hit vector + HDR core |
| `impact_medium` | impacts | `impact_medium_wedge_fan` | Medium directional wedge shard fan + HDR core + embers |
| `impact_heavy` | impacts | `impact_heavy_spike_cone` | Heavy directional spike cone + rock/metal chips + HDR core |
| `impact_crit` | impacts | `impact_crit_star_flash` | Directional burst + crossed 4-point star-flash HDR silhouette |
| `death_poof_leaf` | impacts | `death_leaf_whirl` | Swirling green leaf chunks + soft foliage puff |
| `death_poof_rock` | impacts | `death_rock_crumble` | Tumbling stone blocks + heavy dust cloud |
| `death_poof_spore` | impacts | `death_spore_plume` | Expanding toxic-green spore plume + floating spore chunks |
| `parry` | defense | `parry_faceted_dome_shards` | 9-sided faceted dome crown with depth-softened contact rim + 12 radial diamond shards |
| `guard_block` | defense | `guard_hex_shield` | Faceted 6-sided hex shield plate oriented to hit vector + HDR spark |
| `perfect_dodge` | defense | `perfect_dodge_time_lens` | Optical screen-space shockwave ripple + trailing afterimage streak (gated off on low tier) |
| `fist_jab` | hands | `fist_jab_snap_lines` | 4 crisp forward snap-line wedges + knuckle pop core |
| `fist_cross` | hands | `fist_cross_crescent_ribbon` | Curved banked crescent ribbon trail with noise erosion |
| `fist_uppercut` | hands | `upward_chevron_stack` | 3 chunky rising chevrons (`^`) + 5-7 rock chips in narrow V + bright core star-flash + anticipation foot dust |
| `weapon_sword_slash` | weapons | `sword_erosion_crescent` | Wide banked crescent slash ribbon with noise-erosion edge |
| `weapon_spear_thrust` | weapons | `needle_streak` | Long sharp tapered gradient-eroded needle streak + parallel speed lines + pierce-flare at target |
| `weapon_hammer_slam` | weapons | `hammer_radial_fissures` | 7 radial ground fissure cracks (AoE-matched) + flying rock shards |
| `weapon_pistol_shot` | weapons | `pistol_star_muzzle_tracer` | 4-point star muzzle flash + thin bright tracer streak |
| `weapon_staff_bolt` | weapons | `staff_thorn_spiral` | Spiraling thorn-shard burst + emerald bloom core |
| `weapon_windup_glint` | weapons | `weapon_charge_glint` | Compact rotating 4-point diamond anticipation glint at `trailAnchor` |
| `weapon_swap_glint` | weapons | `weapon_swap_spark` | Quick swap-lock spark at `trailAnchor` |
| `bram_dash` | heroes | `twin_skid_trails` | Twin parallel ground dust skid trails + side rock/dust spray + white body speed lines + cobalt afterimage |
| `bram_backstep` | heroes | `twin_skid_trails_short` | Shorter twin parallel dust skid trails + side spray + speed lines |
| `bram_q` | heroes | `bram_aegis_giant_hands` | Two translucent stone hands clamping inward + cobalt ground sigil + rock shatter |
| `bram_e` | heroes | `bram_ward_chain_cage` | 3 linked hex chain rings spiraling inward into a locked cage |
| `lyra_dash` | heroes | `lyra_phase_black_hole` | Inward spiral accretion disc + warped blink streak + reverse sparks |
| `lyra_backstep` | heroes | `lyra_phase_short_blink` | Compact black-hole departure + short warped streak |
| `lyra_q` | heroes | `lyra_arcane_orb_volley` | 4 orbiting orbs launching in staggered fan with ribbon trails |
| `lyra_e` | heroes | `lyra_frost_nova_spikes` | 16 radial ice crystal spikes in 2 outward waves + cyan frost decal + white core |
| `enemy_moss_claw` | enemies | `moss_thorny_claw_slashes` | 3 jagged thorny green-gold claw slashes + moss chunk burst |
| `enemy_spore_pod` | enemies | `spore_dripping_pod_splat` | Violet-green spore pod splat + arcing droplets |
| `enemy_bramble_ram` | enemies | `bramble_charge_splinters` | Charge path dust strips + wood splinters and crushed leaves |
| `enemy_bark_bash` | enemies | `bark_plank_splinter_bash` | Wide bark-plank bash arc + splinter fan |
| `enemy_guard_break` | enemies | `bark_plates_shatter` | Shattering bark shield plates flying outward |
| `enemy_puffball_explode` | enemies | `radial_spore_burst_dome` | Squash hold + 12 radial 3D spore puffs + 7 ground streaks + mushroom chunks + AoE dust push |
| `enemy_shaman_summon` | enemies | `shaman_root_sigil_erupt` | Erupting roots + glowing non-swirl geometric SDF root sigil |
| `enemy_sprite_spawn` | enemies | `thorn_sprite_leaf_poof` | Compact sprouting leaf burst |
| `boss_root_slam` | boss | `boss_root_pillars_erupt` | 7 thick faceted root pillars bursting across circle + collapsing bark chips |
| `boss_vine_sweep` | boss | `boss_segmented_thorn_vine` | 10-segment spiked thorn vine sweeping exact cone arc + leaf spray |
| `boss_seed_barrage` | boss | `boss_seed_ring_sprouts` | Glowing seed ring with trails + impact sprouts |
| `boss_thorn_burst` | boss | `boss_hooked_thorn_spikes` | 12 organic hooked brown-green thorn spikes with glowing tips + dirt puff |
| `boss_summon_thornlings` | boss | `boss_root_summon_sigils` | Geometric root summon sigils + sprouting roots |
| `boss_rolling_charge` | boss | `boss_rolling_root_bundle` | Tumbling root-bundle cluster + dust trail + bark shower |
| `boss_intro` | boss | `boss_intro_awaken` | Awakening roots + bark crack glint + falling leaves |
| `boss_phase_roar` | boss | `boss_phase_leaf_blast` | Radial leaf blast + chest invulnerable heart-glow + optical pulse |
| `boss_posture_break` | boss | `boss_amber_crack_break` | Glowing amber crack lines persisting 3s + falling sparks + seal flash |
| `boss_death` | boss | `boss_death_shatter_bloom` | Spreading cracks + falling bark chunks + final light/leaf burst + fireflies |
| `room_gate_slam` | room | `room_gate_slam_dust` | Gate close dust burst + slam sparks / open glint |
| `room_exit_portal` | room | `room_portal_light_pillar` | Vertical light pillar with rising motes (no spiral) |
| `room_pickup_burst` | room | `room_pickup_spark` | Compact pickup collect glint burst |
| `room_hazard_cue` | room | `room_hazard_ripple` | Thorn pop-up / bog ripple / pit crumble dust |
| `enemy_skeleton_slash` | crypt | `crypt_bone_crescent_slash` | Bone blade crescent arc + bone dust puff |
| `enemy_bone_bolt` | crypt | `crypt_fletched_bone_bolt` | Fletched bone bolt streak + splinter fade |
| `enemy_ossuary_bash` | crypt | `crypt_ossuary_shield_wave` | Heavy bone tower-shield shock arc + mortar dust |
| `enemy_wraith_blink` | crypt | `crypt_wraith_spectral_rift` | Cyan mist rift + twin spectral claw slashes |
| `enemy_coffin_slam` | crypt | `crypt_coffin_slab_quake` | 3-step stone coffin ground fracture + rubble |
| `enemy_necro_summon` | crypt | `crypt_necro_soul_sigil` | Green soul pillars + blink mist |
| `boss_scepter_slam` | crypt | `crypt_boss_scepter_shock_arc` | Bone Regent cone scepter crush + amber dust |
| `boss_bone_spear_volley` | crypt | `crypt_boss_bone_spear_fan` | 3-line bone spear fan eruption + bone shards |
| `boss_call_skeletons` | crypt | `crypt_boss_ossuary_beacon` | Grave mound summon beacon + rising ash |
| `boss_orbiter_barrage` | crypt | `crypt_boss_skull_wisp_ring` | Orbiting skull wisp ring + cyan trails |
| `boss_crypt_collapse` | crypt | `crypt_boss_ceiling_collapse` | Collapsing slab drop burst + pit smoke |
| `boss_spectral_dash` | crypt | `crypt_boss_spectral_dash_wake` | Spectral dash cyan afterimage wake + skid dust |
| `crypt_spike_floor` | crypt | `crypt_bone_spike_grid` | Bone-iron floor spikes thrusting up + dust |
| `crypt_tile_collapse` | crypt | `crypt_cracked_slab_fall` | Cracked slab plunge + abyss mist |
| `crypt_dust_motes` | crypt | `crypt_ambient_ash_motes` | P3 drifting crypt ash motes |
| `crypt_candle_glow` | crypt | `crypt_candle_ember_flicker` | P3 warm candle ember flicker & smoke wisp |
| `crypt_pebbles` | crypt | `crypt_ceiling_pebble_drop` | P3 ceiling grit & falling pebbles |

## Reserved Silhouettes (Planned Future Characters)

| Effect ID | Category | Silhouette ID | Planned Geometry |
| :--- | :--- | :--- | :--- |
| `fire_wall` | heroes | `rolling_flame_sheet` | Rolling wall of layered stylized flame sheets (reserved for future hero) |
