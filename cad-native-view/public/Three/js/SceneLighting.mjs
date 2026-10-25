export function addDefaultModelLighting(scene, THREE) {
  const lights = new THREE.Group()
  lights.name = 'ODA Default Model Lighting'
  lights.userData.isEditorLighting = true

  const ambient = new THREE.AmbientLight(0xffffff, 0.45)
  ambient.name = 'ODA Ambient Fill'
  lights.add(ambient)

  const hemisphere = new THREE.HemisphereLight(0xffffff, 0x737b86, 0.8)
  hemisphere.name = 'ODA Hemisphere Fill'
  lights.add(hemisphere)

  const directions = [
    { name: 'ODA Key Light', position: [5, 8, 6], intensity: 1.1 },
    { name: 'ODA Front Fill', position: [-6, 4, 5], intensity: 0.45 },
    { name: 'ODA Back Fill', position: [0, 5, -7], intensity: 0.4 }
  ]

  for (const direction of directions) {
    const light = new THREE.DirectionalLight(0xffffff, direction.intensity)
    light.name = direction.name
    light.position.set(...direction.position)
    lights.add(light)
  }

  scene.add(lights)
  return lights
}
