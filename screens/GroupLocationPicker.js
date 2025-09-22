import React, { useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import MapView, { Marker } from 'react-native-maps';
import { GooglePlacesAutocomplete } from 'react-native-google-places-autocomplete';

export default function GroupLocationPicker({ groupForm, setGroupForm }) {
  return (
    <View style={styles.container}>
      <Text style={styles.label}>Cerca indirizzo</Text>
      <GooglePlacesAutocomplete
        placeholder="Inserisci indirizzo"
        fetchDetails={true}
        onPress={(data, details = null) => {
          const location = details.geometry.location;
          const cityComponent = details.address_components.find(c =>
            c.types.includes('locality') || c.types.includes('administrative_area_level_2')
          );
          const cityName = cityComponent ? cityComponent.long_name : '';

          setGroupForm({
            ...groupForm,
            city: cityName,
            address: data.description,
            latitude: location.lat,
            longitude: location.lng,
          });
        }}
        query={{
          key: 'LA_TUA_GOOGLE_API_KEY', // <--- inserisci la tua API key qui
          language: 'it',
          types: 'address',
        }}
        styles={{
          textInputContainer: { width: '100%' },
          textInput: { height: 40, color: '#5d5d5d', fontSize: 16 },
        }}
      />

      <Text style={styles.info}>Città: {groupForm.city}</Text>
      <Text style={styles.info}>Indirizzo: {groupForm.address}</Text>

      {groupForm.latitude && groupForm.longitude && (
        <MapView
          style={styles.map}
          initialRegion={{
            latitude: groupForm.latitude,
            longitude: groupForm.longitude,
            latitudeDelta: 0.01,
            longitudeDelta: 0.01,
          }}
        >
          <Marker coordinate={{ latitude: groupForm.latitude, longitude: groupForm.longitude }} />
        </MapView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 20 },
  label: { fontWeight: 'bold', marginBottom: 8 },
  info: { marginTop: 10 },
  map: { width: '100%', height: 200, marginTop: 10 },
});
